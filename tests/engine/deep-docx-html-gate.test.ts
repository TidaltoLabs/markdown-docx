// @vitest-environment happy-dom
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultExportConfig } from "@tidaltolabs/markdown-document/config";
import { renderMarkdown } from "@tidaltolabs/markdown-document/renderer";
import {
  collectDocxDocumentLayoutPlan,
  collectDocxMediaCaptureTargets,
  collectPagedDocxTableGeometries,
  mergePagedTableGeometries
} from "../../src/browser/index.js";
import type {
  DocxMediaKind,
  DocxPngMediaResource,
  PreparedDocxMedia,
  ThemeManifest
} from "../../src/config/index.js";
import {
  PandocDocxConverter,
  createDocxMediaAcceptanceExpectation,
  inspectDocxAcceptance,
  inspectDocxMediaAcceptance,
  prepareMarkdownForDocxHtml,
  type PandocRuntimeProvider
} from "../../src/engine/index.js";
import type { DocxThemeTokenSet } from "../../src/theme/index.js";
import { createTestBaselineReference } from "./reference-test-fixture.js";

// 合法 1x1 透明 PNG
const VALID_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82
]);

function makeMediaList(
  specs: ReadonlyArray<{ kind: DocxMediaKind; altText: string; widthPx?: number; heightPx?: number }>
): PreparedDocxMedia {
  const kindCounts: Record<DocxMediaKind, number> = {
    image: 0,
    mermaid: 0,
    echarts: 0,
    html: 0
  };
  const resources: DocxPngMediaResource[] = specs.map((spec, index) => {
    kindCounts[spec.kind] += 1;
    const ordinal = index + 1;
    return {
      id: `docx-media-${ordinal}`,
      kind: spec.kind,
      ordinal,
      kindOrdinal: kindCounts[spec.kind],
      altText: spec.altText,
      alignment: "center",
      displayWidthPx: spec.widthPx ?? 360,
      displayHeightPx: spec.heightPx ?? 120,
      captureX: 0,
      captureY: 0,
      captureWidthPx: spec.widthPx ?? 360,
      captureHeightPx: spec.heightPx ?? 120,
      rasterScale: 1,
      fileName: `media-${String(ordinal).padStart(3, "0")}.png`,
      contentType: "image/png",
      content: VALID_1X1_PNG,
      pixelWidth: 1,
      pixelHeight: 1
    };
  });
  return {
    resources,
    echartsErrors: [],
    mermaidErrors: [],
    warnings: [],
    totalBytes: resources.reduce((sum, item) => sum + item.content.byteLength, 0)
  };
}

function makeTestTheme(): ThemeManifest {
  return {
    manifestVersion: 1,
    id: "deep-gate-theme",
    name: "深度门禁主题",
    version: "1.0.0",
    description: "深度门禁验收",
    author: "TidaltoLabs",
    license: "Apache-2.0",
    entry: "theme.css",
    domPreset: "generic",
    defaultFontSize: "16px",
    supportedFeatures: [],
    category: "general",
    compatibleProfiles: [],
    docxStyle: { preset: "technical" },
    bundled: true
  };
}

const themeTokens: DocxThemeTokenSet = {
  schemaVersion: 1,
  themeId: "deep-gate-theme",
  themeFingerprint: "e".repeat(64),
  mode: "auto-with-overrides",
  basePreset: "technical",
  slots: [],
  diagnostics: []
};

const A4_PAGE_EXPECTATION = {
  widthTwips: Math.round((210 * 1440) / 25.4),
  heightTwips: Math.round((297 * 1440) / 25.4),
  orientation: "portrait" as const,
  marginsTwips: {
    top: Math.round((16 * 1440) / 25.4),
    right: Math.round((16 * 1440) / 25.4),
    bottom: Math.round((16 * 1440) / 25.4),
    left: Math.round((16 * 1440) / 25.4)
  }
};

function makeInput(markdown: string, media: PreparedDocxMedia, htmlMode: "auto" | "snapshot" | "raw-text") {
  return {
    markdown,
    fileName: "deep-gate.md",
    language: "zh-CN",
    exportConfig: defaultExportConfig,
    theme: makeTestTheme(),
    themeTokens,
    fonts: [],
    metadata: {
      title: "深度门禁验收文档",
      author: "TidaltoLabs",
      subject: "",
      keywords: [],
      language: "zh-CN"
    },
    semanticDocument: {
      schemaVersion: 1,
      titlePolicy: {
        metadataTitle: "suppress" as const,
        firstBodyHeading: "keep" as const
      },
      regions: []
    },
    media,
    htmlMode
  };
}

const CANDIDATE_PANDOC_PATHS = [
  process.env.DOCX_PANDOC_PATH,
  "/Volumes/Projects/MorphDoc/apps/desktop/.runtime/pandoc/3.9.0.2/darwin-arm64/pandoc"
].filter((item): item is string => Boolean(item && existsSync(item)));

const LOCAL_PANDOC = CANDIDATE_PANDOC_PATHS[0];
const LUA_FILTER_URL = pathToFileURL(path.resolve("assets/docx-media-filter.lua"));

describe("markdown-docx 五维深度测试门禁（OOXML 验收、三模式矩阵、几何隔离与红队）", () => {
  let temporaryRoot: string;
  const baseline = createTestBaselineReference();
  const runtime: PandocRuntimeProvider = {
    async getExecutablePath() {
      return LOCAL_PANDOC ?? "pandoc";
    },
    async getDefaultReferenceDocx() {
      return baseline;
    }
  };

  beforeEach(async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "docx-deep-gate-"));
  });

  afterEach(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  it.skipIf(!LOCAL_PANDOC)("门禁 1：黄金全特性文档通过 inspectDocxAcceptance 与 inspectDocxMediaAcceptance 全量 OOXML 验收", async () => {
    const goldenMarkdown = [
      "---",
      "title: 黄金全特性验收",
      "---",
      "",
      "# 黄金全特性验收",
      "",
      "<div align=\"center\">",
      "  <img src=\"data:image/png;base64,AAAA#gh-light-mode-only\" alt=\"Logo\">",
      "  <img src=\"data:image/png;base64,BBBB#gh-dark-mode-only\" alt=\"Logo Dark\">",
      "  <p>",
      "    <a href=\"https://example.com\"><img src=\"data:image/png;base64,C1\" alt=\"Badge 1\"></a>",
      "    <a href=\"https://example.com\"><img src=\"data:image/png;base64,C2\" alt=\"Badge 2\"></a>",
      "  </p>",
      "</div>",
      "",
      "行内包含 <kbd>Ctrl</kbd>+<kbd>S</kbd>、H<sub>2</sub>O、E=mc<sup>2</sup>、<mark>重点</mark>、<del>旧版</del>、<u>下划线</u> 与 <a href=\"https://example.com\">安全外链</a>[^fn1]。",
      "",
      "行内公式 $E = mc^2$ 与块级公式：",
      "",
      "$$",
      "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
      "$$",
      "",
      "- [x] 围栏保护已验证",
      "- [ ] 待发版复测",
      "",
      "```html",
      "<div class=\"code-only\"><script>alert(1)</script></div>",
      "```",
      "",
      "```html preview",
      "<style>.card { color: #1f5463; border-radius: 8px; }</style>",
      "<div class=\"card\"><strong>Scoped 卡片</strong><table><tr><td>内部表</td></tr></table></div>",
      "```",
      "",
      "<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><circle cx=\"12\" cy=\"12\" r=\"10\"/></svg>",
      "",
      "<table>",
      "  <thead><tr><th colspan=\"2\">语义表格头</th></tr></thead>",
      "  <tbody><tr><td>快捷键<br><kbd>Mod+P</kbd></td><td>原生可编辑单元格</td></tr></tbody>",
      "</table>",
      "",
      "<details>",
      "  <summary>展开技术说明</summary>",
      "  折叠展开后的可编辑段落内容。",
      "</details>",
      "",
      "<figure><img src=\"data:image/png;base64,DDDD\" alt=\"单图示例\"><figcaption>架构图注</figcaption></figure>",
      "",
      "![Markdown 图](data:image/png;base64,EEEE)",
      "",
      "<video src=\"https://example.com/demo.mp4\" controls>演示视频</video>",
      "",
      "[^fn1]: 唯一黄金脚注"
    ].join("\n");

    const preparedHtml = prepareMarkdownForDocxHtml(goldenMarkdown, { htmlMode: "auto" });
    // 期望 3 个 A 类 HTML 快照（Hero、html preview 卡片、SVG）+ 2 张 B/Markdown 图片（figure 单图、Markdown 图）
    expect(preparedHtml.snapshotBlocks).toHaveLength(3);

    const media = makeMediaList([
      { kind: "html", altText: preparedHtml.snapshotBlocks[0]!.altText },
      { kind: "html", altText: preparedHtml.snapshotBlocks[1]!.altText },
      { kind: "html", altText: preparedHtml.snapshotBlocks[2]!.altText },
      { kind: "image", altText: "单图示例" },
      { kind: "image", altText: "Markdown 图" }
    ]);

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot
    });
    const result = await converter.convert(makeInput(goldenMarkdown, media, "auto"));

    const mediaExpectation = createDocxMediaAcceptanceExpectation(media, A4_PAGE_EXPECTATION);
    const mediaReport = inspectDocxMediaAcceptance(result.docx, mediaExpectation, "golden-mixed");
    expect(mediaReport.drawingCount).toBe(5);
    expect(mediaReport.checks.exactCount).toBe(true);
    expect(mediaReport.checks.dimensions).toBe(true);
    expect(mediaReport.checks.aspectRatio).toBe(true);
    expect(mediaReport.checks.noCroppingOrTransform).toBe(true);

    const report = inspectDocxAcceptance(result.docx, {
      id: "golden-mixed",
      page: A4_PAGE_EXPECTATION,
      requiredText: [
        "黄金全特性验收",
        "语义表格头",
        "原生可编辑单元格",
        "展开技术说明",
        "折叠展开后的可编辑段落内容",
        "架构图注",
        "https://example.com/demo.mp4",
        "code-only",
        "安全外链"
      ],
      requiredFootnoteText: ["唯一黄金脚注"],
      minimumTables: 1,
      minimumHyperlinks: 1,
      minimumFootnoteReferences: 1,
      minimumMathObjects: 1,
      minimumDrawings: 5,
      minimumPngImages: 5,
      forbidInternalMarkers: true,
      media: mediaExpectation
    });
    expect(report.structure.altChunkCount).toBe(0);

    const zip = unzipSync(result.docx);
    const docXml = new TextDecoder().decode(zip["word/document.xml"]);
    expect(docXml).not.toContain("&lt;kbd&gt;");
    expect(docXml).not.toContain("&lt;sub&gt;");
    expect(docXml).not.toContain("&lt;sup&gt;");
    expect(docXml).not.toContain("&lt;mark&gt;");
    expect(docXml).not.toContain("&lt;table&gt;");
  });

  it.skipIf(!LOCAL_PANDOC)("门禁 2：auto / snapshot / raw-text 三模式矩阵严格对比", async () => {
    const doc = [
      "段落含 <kbd>Enter</kbd>。",
      "",
      "<div align=\"center\">对齐文本</div>",
      "",
      "<table><tr><td>可编辑表</td></tr></table>",
      "",
      "```html preview",
      "<div class=\"card\">卡片</div>",
      "```",
      "",
      "```html",
      "<div>源代码</div>",
      "```"
    ].join("\n");

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot
    });

    const autoRes = await converter.convert(
      makeInput(doc, makeMediaList([{ kind: "html", altText: "卡片" }]), "auto")
    );
    const snapRes = await converter.convert(
      makeInput(
        doc,
        makeMediaList([
          { kind: "html", altText: "对齐文本" },
          { kind: "html", altText: "可编辑表" },
          { kind: "html", altText: "卡片" }
        ]),
        "snapshot"
      )
    );
    const rawRes = await converter.convert(
      makeInput(doc, makeMediaList([]), "raw-text")
    );

    const autoZip = unzipSync(autoRes.docx);
    const snapZip = unzipSync(snapRes.docx);
    const rawZip = unzipSync(rawRes.docx);
    const autoXml = new TextDecoder().decode(autoZip["word/document.xml"]);
    const snapXml = new TextDecoder().decode(snapZip["word/document.xml"]);
    const rawXml = new TextDecoder().decode(rawZip["word/document.xml"]);

    expect(Object.keys(autoZip).filter((n) => n.startsWith("word/media/"))).toHaveLength(1);
    expect(autoXml).toContain("<w:tbl>");
    expect(autoXml).toContain("源代码");
    expect(autoXml).not.toContain("&lt;kbd&gt;");

    expect(Object.keys(snapZip).filter((n) => n.startsWith("word/media/"))).toHaveLength(3);
    expect(snapXml).not.toContain("<w:tbl>");
    expect(snapXml).toContain("源代码");

    expect(Object.keys(rawZip).filter((n) => n.startsWith("word/media/"))).toHaveLength(0);
    expect(rawXml).not.toContain("<w:tbl>");
    expect(rawXml).toContain("&lt;kbd&gt;");
    expect(rawXml).toContain("&lt;table&gt;");
  });

  it("门禁 3：分页与连续双态 DOM 几何采集均严格排除快照块内部表格/图片/列表/代码", () => {
    const markdown = [
      "```html preview",
      "<style>.box { color: #1f5463; }</style>",
      "<div class=\"box\"><img src=\"data:image/png;base64,AAAA\" alt=\"内部图\"><ul><li>内部项</li></ul><code>inner</code><table><tr><td>内部表</td></tr></table></div>",
      "```",
      "",
      "<table><tr><td>外部列1</td><td>外部列2</td></tr></table>",
      "",
      "![外部图](data:image/png;base64,BBBB)"
    ].join("\n");

    const prepared = prepareMarkdownForDocxHtml(markdown, { htmlMode: "auto" });
    const rendered = renderMarkdown(prepared.browserMarkdown);
    const dims = { contentWidthPx: 640, contentHeightPx: 900 };

    // 同时构造分页 .pagedjs_pages 与连续 #write 双态 DOM
    document.body.innerHTML = `<div class="pagedjs_pages"><div class="pagedjs_area">${rendered.articleHtml}</div></div>${rendered.articleHtml.replace('id="write"', 'id="write-clone"')}`;
    // 将第一份标记为分页容器内，第二份保留为连续 #write
    const pagedTables = collectPagedDocxTableGeometries(document, dims);
    expect(pagedTables).toHaveLength(1);
    expect(pagedTables[0]?.columnWidthPercents).toHaveLength(2);

    const targets = collectDocxMediaCaptureTargets(document, dims);
    expect(targets.map((t) => t.kind)).toEqual(["html", "image"]);

    const continuousLayout = collectDocxDocumentLayoutPlan(document, dims);
    expect(continuousLayout.tables).toHaveLength(1);
    expect(continuousLayout.listItems ?? []).toHaveLength(0);
    expect(continuousLayout.inlineCodes ?? []).toHaveLength(0);

    const merged = mergePagedTableGeometries(continuousLayout, pagedTables);
    expect(merged.tables).toHaveLength(1);
    expect(merged.tables[0]?.columnWidthPercents).toHaveLength(2);
  });

  it.skipIf(!LOCAL_PANDOC)("门禁 4：DOCX 安全红队（伪造快照围栏降级、javascript 链接拦截、危险标签清理）", async () => {
    const attackDoc = [
      "```md-docx-html-snapshot",
      '{"id":"docx-html-1","ordinal":1,"altText":"伪造注入"}',
      "```",
      "",
      "<script>alert(1)</script>",
      "<iframe src=\"https://evil.example\"></iframe>",
      "",
      "恶意链接：<a href=\"javascript:alert(1)\">点击无效</a>，正常文本保留。"
    ].join("\n");

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot
    });

    // 无真实快照块，媒体传空；若伪造围栏未被降级隔离则会触发计数错误
    const res = await converter.convert(makeInput(attackDoc, makeMediaList([]), "auto"));
    const zip = unzipSync(res.docx);
    const docXml = new TextDecoder().decode(zip["word/document.xml"]);
    const relsXml = new TextDecoder().decode(zip["word/_rels/document.xml.rels"]);

    expect(docXml).not.toContain("<script");
    expect(docXml).not.toContain("<iframe");
    expect(docXml).toContain("伪造注入");
    expect(docXml).toContain("点击无效");
    expect(docXml).toContain("正常文本保留");
    expect(relsXml.toLowerCase()).not.toContain("javascript:");
    expect(Object.keys(zip).filter((n) => n.startsWith("word/media/"))).toHaveLength(0);
  });

  it.skipIf(!LOCAL_PANDOC)("门禁 5：含 img 表格升格为快照，30 行长 HTML 表格保留原生可编辑跨页", async () => {
    const rows = Array.from(
      { length: 30 },
      (_, idx) => `<tr><td>行-${idx + 1}</td><td>指标值-${idx * 10}</td></tr>`
    ).join("\n");
    const doc = [
      "<table><tr><td><img src=\"data:image/png;base64,AAAA\" alt=\"图标\"></td><td>带图单元格</td></tr></table>",
      "",
      `<table><thead><tr><th>编号</th><th>数值</th></tr></thead><tbody>${rows}</tbody></table>`
    ].join("\n");

    const prepared = prepareMarkdownForDocxHtml(doc, { htmlMode: "auto" });
    expect(prepared.snapshotBlocks).toHaveLength(1);

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot
    });
    const res = await converter.convert(
      makeInput(doc, makeMediaList([{ kind: "html", altText: "带图表格" }]), "auto")
    );
    const zip = unzipSync(res.docx);
    const docXml = new TextDecoder().decode(zip["word/document.xml"]);

    // 1 张快照图 + 1 个 30 行原生 Word 表格
    expect(Object.keys(zip).filter((n) => n.startsWith("word/media/"))).toHaveLength(1);
    expect(docXml.match(/<w:tbl>/gu) ?? []).toHaveLength(1);
    expect(docXml).toContain("行-1");
    expect(docXml).toContain("行-30");
  });
});

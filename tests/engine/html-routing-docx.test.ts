// @vitest-environment happy-dom
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultExportConfig } from "@tidaltolabs/markdown-document/config";
import { renderMarkdown } from "@tidaltolabs/markdown-document/renderer";
import { collectDocxMediaCaptureTargets, collectDocxDocumentLayoutPlan } from "../../src/browser/index.js";
import {
  docxExportRequestSchema,
  type DocxPngMediaResource,
  type PreparedDocxMedia,
  type ThemeManifest
} from "../../src/config/index.js";
import {
  PandocDocxConversionError,
  PandocDocxConverter,
  prepareMarkdownForDocxHtml,
  type PandocProcessRunner,
  type PandocRuntimeProvider
} from "../../src/engine/index.js";
import type { DocxThemeTokenSet } from "../../src/theme/index.js";
import { createTestBaselineReference } from "./reference-test-fixture.js";

// 合法 1x1 透明 PNG（用于 Pandoc 真实生成 DOCX 验收）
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

function makeHtmlResource(ordinal: number, altText: string): DocxPngMediaResource {
  return {
    id: `docx-media-${ordinal}`,
    kind: "html",
    ordinal,
    kindOrdinal: ordinal,
    altText,
    alignment: "center",
    displayWidthPx: 480,
    displayHeightPx: 160,
    captureX: 0,
    captureY: 0,
    captureWidthPx: 480,
    captureHeightPx: 160,
    rasterScale: 1,
    fileName: `media-${String(ordinal).padStart(3, "0")}.png`,
    contentType: "image/png",
    content: VALID_1X1_PNG,
    pixelWidth: 1,
    pixelHeight: 1
  };
}

function makeTestTheme(): ThemeManifest {
  return {
    manifestVersion: 1,
    id: "test-theme",
    name: "测试主题",
    version: "1.0.0",
    description: "测试",
    author: "测试",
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
  themeId: "test-theme",
  themeFingerprint: "d".repeat(64),
  mode: "auto-with-overrides",
  basePreset: "technical",
  slots: [],
  diagnostics: []
};

function makeMedia(resources: DocxPngMediaResource[]): PreparedDocxMedia {
  return {
    resources,
    echartsErrors: [],
    mermaidErrors: [],
    warnings: [],
    totalBytes: resources.reduce((sum, item) => sum + item.content.byteLength, 0)
  };
}

function makeInput(markdown: string, media: PreparedDocxMedia, htmlMode?: "auto" | "snapshot" | "raw-text") {
  return {
    markdown,
    fileName: "html-routing.md",
    language: "zh-CN",
    exportConfig: defaultExportConfig,
    theme: makeTestTheme(),
    themeTokens,
    fonts: [],
    metadata: {
      title: "HTML 混合测试",
      author: "测试",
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
    ...(htmlMode ? { htmlMode } : {})
  };
}

const CANDIDATE_PANDOC_PATHS = [
  process.env.DOCX_PANDOC_PATH,
  "/Volumes/Projects/MorphDoc/apps/desktop/.runtime/pandoc/3.9.0.2/darwin-arm64/pandoc"
].filter((item): item is string => Boolean(item && existsSync(item)));

const LOCAL_PANDOC = CANDIDATE_PANDOC_PATHS[0];
const LUA_FILTER_URL = pathToFileURL(path.resolve("assets/docx-media-filter.lua"));

describe("DOCX HTML 分层混合路由契约与浏览器采集", () => {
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
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "docx-html-routing-"));
  });

  afterEach(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  it("docxExportRequestSchema 默认 htmlMode 为 auto 并校验合法枚举", () => {
    const parsedDefault = docxExportRequestSchema.parse({
      markdown: "# 标题",
      exportConfig: defaultExportConfig
    });
    expect(parsedDefault.htmlMode).toBe("auto");

    const parsedSnapshot = docxExportRequestSchema.parse({
      markdown: "# 标题",
      exportConfig: defaultExportConfig,
      htmlMode: "snapshot"
    });
    expect(parsedSnapshot.htmlMode).toBe("snapshot");

    expect(() =>
      docxExportRequestSchema.parse({
        markdown: "# 标题",
        exportConfig: defaultExportConfig,
        htmlMode: "invalid-mode"
      })
    ).toThrow();
  });

  it("浏览器采集将 [data-md-docx-html-snapshot] 识别为 html，且排除其内部 img 与 table 避免重复计数", () => {
    const markdown = [
      "```html preview",
      "<style>.card { color: #1f5463; }</style>",
      "<div class=\"card\"><img src=\"data:image/png;base64,AAAA\" alt=\"内部图\"><table><tr><td>内部表</td></tr></table></div>",
      "```",
      "",
      "<table><tr><td>外部表</td></tr></table>",
      "",
      "![外部图](data:image/png;base64,BBBB)"
    ].join("\n");

    const prepared = prepareMarkdownForDocxHtml(markdown, { htmlMode: "auto" });
    const rendered = renderMarkdown(prepared.browserMarkdown);
    document.body.innerHTML = rendered.articleHtml;

    const dims = { contentWidthPx: 640, contentHeightPx: 900 };
    const targets = collectDocxMediaCaptureTargets(document, dims);
    expect(targets.map((t) => t.kind)).toEqual(["html", "image"]);
    expect(targets[0]?.kindOrdinal).toBe(1);
    expect(targets[1]?.kindOrdinal).toBe(1);

    const layout = collectDocxDocumentLayoutPlan(document, dims);
    // 快照块内部表格必须被排除，仅保留外部可编辑表格
    expect(layout.tables).toHaveLength(1);
  });

  it("converter 在 html 快照数量与媒体捕获不匹配时抛错，并透传 MD_DOCX_HTML_MODE", async () => {
    const markdown = "```html preview\n<div>卡片</div>\n```";
    const converterMismatch = new PandocDocxConverter({
      runtime,
      temporaryRoot,
      runner: vi.fn<PandocProcessRunner>()
    });

    await expect(
      converterMismatch.convert(makeInput(markdown, makeMedia([]), "auto"))
    ).rejects.toThrow(PandocDocxConversionError);

    let seenEnvMode = "";
    let seenMarkdown = "";
    const runner = vi.fn<PandocProcessRunner>(async (_exe, args, opts) => {
      seenEnvMode = opts.env.MD_DOCX_HTML_MODE ?? "";
      const mdPath = args[0]!;
      seenMarkdown = await readFile(mdPath, "utf8");
      const refIdx = args.indexOf("--reference-doc");
      const outIdx = args.indexOf("--output");
      await import("node:fs/promises").then((fs) =>
        fs.copyFile(args[refIdx + 1]!, args[outIdx + 1]!)
      );
      return {
        outcome: "completed",
        exitCode: 0,
        stdout: "",
        stderr: ""
      };
    });

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot,
      runner
    });
    await converter.convert(makeInput(markdown, makeMedia([]), "raw-text"));
    expect(seenEnvMode).toBe("raw-text");
    expect(seenMarkdown).toContain("```html preview");
  });

  it.skipIf(!LOCAL_PANDOC)("真实 Pandoc 3.9.0.2 端到端验证 auto 分层混合路由与 raw-text 回退", async () => {
    const mixedMarkdown = [
      "# HTML 混合 DOCX 验收",
      "",
      "行内包含 <kbd>Ctrl</kbd>+<kbd>S</kbd>、H<sub>2</sub>O、E=mc<sup>2</sup> 与 <mark>重点</mark>。",
      "",
      "```html",
      "<div class=\"code-block\"><script>alert(1)</script></div>",
      "```",
      "",
      "```html preview",
      "<style>.hero { color: #1f5463; border-radius: 8px; }</style>",
      "<div class=\"hero\"><strong>富视觉卡片</strong></div>",
      "```",
      "",
      "<table>",
      "  <thead><tr><th>模块</th><th>策略</th></tr></thead>",
      "  <tbody><tr><td>语义表格</td><td>原生可编辑</td></tr></tbody>",
      "</table>"
    ].join("\n");

    const converter = new PandocDocxConverter({
      runtime,
      luaFilterUrl: LUA_FILTER_URL,
      temporaryRoot
    });

    // 1. auto 模式：A 类卡片生成 PNG 图片、B 类表格生成原生 <w:tbl>、C 类围栏保留代码块、行内无裸标签
    const autoResult = await converter.convert(
      makeInput(
        mixedMarkdown,
        makeMedia([makeHtmlResource(1, "富视觉卡片")]),
        "auto"
      )
    );
    const autoZip = unzipSync(autoResult.docx);
    const autoXml = new TextDecoder().decode(autoZip["word/document.xml"]);

    expect(autoXml).toContain("word/media/".replace("word/", "") === "media/" ? "r:embed=" : "");
    expect(Object.keys(autoZip).some((name) => name.startsWith("word/media/"))).toBe(true);
    expect(autoXml).toContain("<w:tbl>");
    expect(autoXml).toContain("语义表格");
    expect(autoXml).toContain("原生可编辑");
    expect(autoXml).toContain("Ctrl");
    expect(autoXml).toContain("code-block");
    expect(autoXml).not.toContain("&lt;kbd&gt;");
    expect(autoXml).not.toContain("&lt;sub&gt;");
    expect(autoXml).not.toContain("&lt;mark&gt;");
    expect(autoXml).not.toContain("&lt;table&gt;");

    // 2. raw-text 模式：原样输出裸 HTML 标签字符串
    const rawResult = await converter.convert(
      makeInput(mixedMarkdown, makeMedia([]), "raw-text")
    );
    const rawZip = unzipSync(rawResult.docx);
    const rawXml = new TextDecoder().decode(rawZip["word/document.xml"]);
    expect(rawXml).toContain("&lt;kbd&gt;");
    expect(rawXml).toContain("&lt;table&gt;");

    // 3. snapshot 模式：所有块级 HTML（含表格与对齐 div）全部转为快照图片
    const snapMarkdown = [
      "<div align=\"center\">简单标题</div>",
      "",
      "<table><tr><td>强制快照表</td></tr></table>"
    ].join("\n");
    const snapResult = await converter.convert(
      makeInput(
        snapMarkdown,
        makeMedia([makeHtmlResource(1, "简单标题"), makeHtmlResource(2, "强制快照表")]),
        "snapshot"
      )
    );
    const snapZip = unzipSync(snapResult.docx);
    const snapXml = new TextDecoder().decode(snapZip["word/document.xml"]);
    expect(snapXml).not.toContain("<w:tbl>");
    expect(Object.keys(snapZip).filter((name) => name.startsWith("word/media/")).length).toBe(2);

    // 4. <details> + <video> + 内联 SVG + 单图 <figure> 混合验收
    const complexMarkdown = [
      "<details>",
      "  <summary>折叠标题</summary>",
      "  展开后可编辑正文。",
      "</details>",
      "",
      "<video src=\"https://example.com/demo.mp4\" controls>演示视频</video>",
      "",
      "<svg viewBox=\"0 0 20 20\"><circle cx=\"10\" cy=\"10\" r=\"8\"/></svg>",
      "",
      "<figure><img src=\"data:image/png;base64,AAAA\" alt=\"示例图\"><figcaption>图注说明</figcaption></figure>"
    ].join("\n");
    const imgRes: DocxPngMediaResource = {
      ...makeHtmlResource(1, "示例图"),
      id: "docx-media-2",
      kind: "image",
      ordinal: 2,
      kindOrdinal: 1
    };
    const complexResult = await converter.convert(
      makeInput(
        complexMarkdown,
        makeMedia([makeHtmlResource(1, "SVG 矢量"), imgRes]),
        "auto"
      )
    );
    const complexZip = unzipSync(complexResult.docx);
    const complexXml = new TextDecoder().decode(complexZip["word/document.xml"]);
    expect(complexXml).toContain("折叠标题");
    expect(complexXml).toContain("展开后可编辑正文");
    expect(complexXml).toContain("https://example.com/demo.mp4");
    expect(complexXml).toContain("图注说明");
    expect(Object.keys(complexZip).filter((name) => name.startsWith("word/media/")).length).toBe(2);
  });
});

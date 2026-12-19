import { describe, expect, it, vi } from "vitest";
import {
  MAXIMUM_DOCX_MEDIA_BYTES,
  buildPreparedDocxMedia,
  computeDocxContentDimensions,
  readDocxPngDimensions,
  validateAndPackDocxMediaCaptures,
  type DocxMediaCapturePlan,
  type ThemeManifest
} from "../src/index.js";
import {
  DOCX_STYLE_SLOTS,
  DocxThemeTokenCoordinator,
  createExplicitDocxThemeStyleSnapshot,
  type DocxThemeStyleCaptureAdapter,
  type DocxThemeStyleSnapshot
} from "../src/theme/index.js";

function makePngBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf[12] = 0x49; // I
  buf[13] = 0x48; // H
  buf[14] = 0x44; // D
  buf[15] = 0x52; // R
  const view = new DataView(buf.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return buf;
}

const samplePlan: DocxMediaCapturePlan = {
  targets: [
    {
      id: "docx-media-1",
      kind: "echarts",
      ordinal: 1,
      kindOrdinal: 1,
      altText: "示例图表",
      alignment: "center",
      displayWidthPx: 400,
      displayHeightPx: 300,
      captureX: 0,
      captureY: 0,
      captureWidthPx: 400,
      captureHeightPx: 300,
      rasterScale: 1
    }
  ],
  echartsErrors: [],
  mermaidErrors: [],
  documentLayout: { tables: [] }
};

describe("markdown-docx v0.8.0 媒体与主题 Token 协调器", () => {
  it("readDocxPngDimensions 解析合法 PNG 并拦截伪造/超限图像", () => {
    expect(readDocxPngDimensions(makePngBytes(400, 300))).toEqual({ width: 400, height: 300 });
    expect(() => readDocxPngDimensions(new Uint8Array(10))).toThrow("不是有效的 PNG");
    expect(() => readDocxPngDimensions(makePngBytes(0, 100))).toThrow("像素尺寸超出限制");
    expect(() => readDocxPngDimensions(makePngBytes(5000, 100))).toThrow("像素尺寸超出限制");
  });

  it("computeDocxContentDimensions 准确计算 A4 正文像素尺寸", () => {
    const dims = computeDocxContentDimensions({
      format: "A4",
      orientation: "portrait",
      margins: { top: "20mm", right: "20mm", bottom: "20mm", left: "20mm" }
    });
    expect(dims.contentWidthPx).toBeGreaterThan(600);
    expect(dims.contentHeightPx).toBeGreaterThan(900);
  });

  it("validateAndPackDocxMediaCaptures 与 buildPreparedDocxMedia 兼容数组与 Map", () => {
    const png = makePngBytes(400, 300);
    const fromArr = validateAndPackDocxMediaCaptures(samplePlan, [{ id: "docx-media-1", png }]);
    const fromMap = validateAndPackDocxMediaCaptures(
      samplePlan,
      new Map([["docx-media-1", Buffer.from(png)]])
    );
    expect(fromArr.resources[0]?.fileName).toBe("media-001.png");
    expect(fromMap.totalBytes).toBe(png.byteLength);

    const prepared = buildPreparedDocxMedia(samplePlan, [{ id: "docx-media-1", png }], ["doc-warn"]);
    expect(prepared.warnings).toEqual(["doc-warn"]);
    expect(prepared.resources).toHaveLength(1);

    expect(() =>
      validateAndPackDocxMediaCaptures(samplePlan, [
        { id: "docx-media-1", png },
        { id: "docx-media-1", png }
      ])
    ).toThrow("重复");
    expect(() =>
      validateAndPackDocxMediaCaptures(samplePlan, [
        { id: "docx-media-1", png: new Uint8Array(MAXIMUM_DOCX_MEDIA_BYTES + 1) }
      ])
    ).toThrow("单文件大小限制");
    expect(() => validateAndPackDocxMediaCaptures(samplePlan, [])).toThrow("不匹配");
    expect(() =>
      validateAndPackDocxMediaCaptures(samplePlan, [{ id: "docx-media-1", png: makePngBytes(100, 100) }])
    ).toThrow("尺寸与捕获计划不一致");
    expect(() => buildPreparedDocxMedia({}, [])).toThrow("计划无效");
  });

  it("DocxThemeTokenCoordinator 支持 explicit 跳过捕获与 browser 模式缓存/失效", async () => {
    const captureThemeStyle = vi.fn(
      async (req: { themeId: string; themeFingerprint: string }): Promise<DocxThemeStyleSnapshot> => ({
        schemaVersion: 1,
        themeId: req.themeId,
        themeFingerprint: req.themeFingerprint,
        viewport: { widthPx: 794, heightPx: 1123, deviceScaleFactor: 1 },
        rootFontSizePx: 16,
        slots: DOCX_STYLE_SLOTS.map(({ name }) => ({ slot: name, matched: false }))
      })
    );
    const adapter: DocxThemeStyleCaptureAdapter = {
      themeStyleBaseUrl: "http://127.0.0.1/theme",
      captureThemeStyle
    };
    const coordinator = new DocxThemeTokenCoordinator(adapter, {
      defaultSharedHighlightCss: "/* hl */"
    });

    const explicitManifest: ThemeManifest = {
      manifestVersion: 1,
      id: "explicit-theme",
      name: "Explicit",
      version: "1.0.0",
      description: "desc",
      category: "formal",
      compatibleProfiles: ["report"],
      bundled: true,
      entry: "theme.css",
      docxStyle: { mode: "explicit", basePreset: "formal" }
    };
    const explicitSnap = createExplicitDocxThemeStyleSnapshot("explicit-theme", "a".repeat(64));
    expect(explicitSnap.slots).toHaveLength(DOCX_STYLE_SLOTS.length);

    const explicitRes = await coordinator.prepare({
      themeManifest: explicitManifest,
      themeCss: "body { color: #111; }"
    });
    expect(explicitRes.tokens.themeId).toBe("explicit-theme");
    expect(captureThemeStyle).not.toHaveBeenCalled();

    const autoManifest: ThemeManifest = {
      ...explicitManifest,
      id: "auto-theme",
      docxStyle: { mode: "auto", basePreset: "general" }
    };
    await coordinator.prepare({ themeManifest: autoManifest, themeCss: "body { color: #222; }" });
    await coordinator.prepare({ themeManifest: autoManifest, themeCss: "body { color: #222; }" });
    expect(captureThemeStyle).toHaveBeenCalledTimes(1);
    expect(coordinator.size).toBe(1);

    coordinator.invalidate("auto-theme");
    expect(coordinator.size).toBe(0);

    // 验证 in-flight 捕获期间调用 invalidate 后，旧快照不会写回缓存
    let resolveCapture!: (s: DocxThemeStyleSnapshot) => void;
    let markStarted!: () => void;
    const captureStarted = new Promise<void>((res) => {
      markStarted = res;
    });
    const slowAdapter: DocxThemeStyleCaptureAdapter = {
      themeStyleBaseUrl: "http://127.0.0.1/theme",
      captureThemeStyle: () =>
        new Promise<DocxThemeStyleSnapshot>((res) => {
          resolveCapture = res;
          markStarted();
        })
    };
    const slowCoord = new DocxThemeTokenCoordinator(slowAdapter);
    const p = slowCoord.prepare({ themeManifest: autoManifest, themeCss: "body { color: #333; }" });
    await captureStarted;
    slowCoord.invalidate("auto-theme");
    resolveCapture({
      schemaVersion: 1,
      themeId: "auto-theme",
      themeFingerprint: "b".repeat(64),
      viewport: { widthPx: 794, heightPx: 1123, deviceScaleFactor: 1 },
      rootFontSizePx: 16,
      slots: DOCX_STYLE_SLOTS.map(({ name }) => ({ slot: name, matched: false }))
    });
    await p;
    expect(slowCoord.size).toBe(0);
  });
});

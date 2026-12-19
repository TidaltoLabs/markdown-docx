/**
 * 统一的 DOCX 媒体尺寸计算、PNG 头部校验与截图打包原语：
 * 消除 `morphdoc-server` 与 `MorphDoc/packages/application` 间的双份维护。
 */
import {
  getPaperDimensionsMm,
  lengthToMillimeters,
  millimetersToCssPixels,
  resolvePageMargins,
  type ExportConfig,
  type ThemeManifest
} from "@tidaltolabs/markdown-document/config";
import {
  MAXIMUM_DOCX_MEDIA_BYTES,
  MAXIMUM_DOCX_MEDIA_EDGE_PIXELS,
  MAXIMUM_DOCX_MEDIA_PIXELS,
  MAXIMUM_DOCX_TOTAL_MEDIA_BYTES,
  docxMediaCapturePlanSchema,
  type DocxMediaCapturePlan,
  type DocxPngMediaResource,
  type PreparedDocxMedia
} from "../config/docx.js";

const DOCX_PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** DOCX 正文区域在 96 DPI 下的 CSS 像素尺寸 */
export interface DocxContentDimensions {
  contentWidthPx: number;
  contentHeightPx: number;
}

/** 单个 DOCX 媒体 PNG 截图项 */
export interface DocxMediaCaptureEntry {
  id: string;
  png: Uint8Array;
}

/** PNG 像素尺寸结果 */
export interface DocxPngDimensions {
  width: number;
  height: number;
}

/**
 * 解析并校验 DOCX 媒体 PNG 文件头（IHDR），确保为合法 PNG 且宽高、总像素未超限。
 *
 * @param content PNG 原始字节数组
 * @returns PNG 实际像素宽高
 */
export function readDocxPngDimensions(content: Uint8Array): DocxPngDimensions {
  if (
    content.byteLength < 24 ||
    DOCX_PNG_SIGNATURE.some((byte, index) => content[index] !== byte) ||
    String.fromCharCode(...content.slice(12, 16)) !== "IHDR"
  ) {
    throw new Error("DOCX 媒体捕获结果不是有效的 PNG 文件");
  }
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (
    width < 1 ||
    height < 1 ||
    width > MAXIMUM_DOCX_MEDIA_EDGE_PIXELS ||
    height > MAXIMUM_DOCX_MEDIA_EDGE_PIXELS ||
    width * height > MAXIMUM_DOCX_MEDIA_PIXELS
  ) {
    throw new Error("DOCX PNG 媒体像素尺寸超出限制");
  }
  return { width, height };
}

/**
 * 按纸张规格、方向与有效页边距计算 DOCX 正文区域在 96 DPI 下的 CSS 像素几何。
 *
 * @param paper 纸张与边距配置
 * @param themeDefaultMargins 主题清单可选默认页边距
 * @returns 正文可用宽高（CSS px）
 */
export function computeDocxContentDimensions(
  paper: ExportConfig["paper"],
  themeDefaultMargins?: NonNullable<ThemeManifest["pageDefaults"]>["margins"]
): DocxContentDimensions {
  const dimensions = getPaperDimensionsMm(paper.format, paper.orientation);
  const margins = resolvePageMargins(paper, themeDefaultMargins);
  const contentWidthMm =
    dimensions.width - lengthToMillimeters(margins.left) - lengthToMillimeters(margins.right);
  const contentHeightMm =
    dimensions.height - lengthToMillimeters(margins.top) - lengthToMillimeters(margins.bottom);
  const contentWidthPx = millimetersToCssPixels(contentWidthMm);
  const contentHeightPx = millimetersToCssPixels(contentHeightMm);
  if (contentWidthPx <= 0 || contentHeightPx <= 0) {
    throw new Error("DOCX 纸张边距过大，正文可用区域必须为正数");
  }
  return { contentWidthPx, contentHeightPx };
}

/**
 * 校验媒体截图数量、唯一性、单文件/总字节上限、PNG 魔数及像素尺寸，
 * 打包生成 `DocxPngMediaResource[]` 与总字节数。
 * 兼容数组 `DocxMediaCaptureEntry[]` 与 `ReadonlyMap<string, Uint8Array>` 两种入参。
 */
export function validateAndPackDocxMediaCaptures(
  plan: DocxMediaCapturePlan,
  captures: readonly DocxMediaCaptureEntry[] | ReadonlyMap<string, Uint8Array>
): { resources: DocxPngMediaResource[]; totalBytes: number } {
  const byId = new Map<string, Uint8Array>();
  let totalBytes = 0;

  const iterable: Iterable<[string, Uint8Array]> =
    captures instanceof Map
      ? captures.entries()
      : (captures as readonly DocxMediaCaptureEntry[]).map(
          (capture): [string, Uint8Array] => [capture.id, capture.png]
        );

  for (const [id, raw] of iterable) {
    if (byId.has(id)) {
      throw new Error(`DOCX 媒体 ${id} 重复`);
    }
    if (raw.byteLength > MAXIMUM_DOCX_MEDIA_BYTES) {
      throw new Error(`DOCX 媒体 ${id} 超过单文件大小限制`);
    }
    totalBytes += raw.byteLength;
    if (totalBytes > MAXIMUM_DOCX_TOTAL_MEDIA_BYTES) {
      throw new Error("DOCX PNG 媒体总大小超过限制");
    }
    const view =
      raw.constructor === Uint8Array
        ? raw
        : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    byId.set(id, view);
  }

  if (byId.size !== plan.targets.length || plan.targets.some((target) => !byId.has(target.id))) {
    throw new Error("DOCX 媒体捕获结果与渲染计划不匹配");
  }

  const resources = plan.targets.map((target): DocxPngMediaResource => {
    const content = byId.get(target.id)!;
    const { width, height } = readDocxPngDimensions(content);
    const expectedWidth = Math.round(target.captureWidthPx * target.rasterScale);
    const expectedHeight = Math.round(target.captureHeightPx * target.rasterScale);
    if (Math.abs(width - expectedWidth) > 2 || Math.abs(height - expectedHeight) > 2) {
      throw new Error(`DOCX 媒体 ${target.id} 的 PNG 尺寸与捕获计划不一致`);
    }
    return {
      ...target,
      fileName: `media-${String(target.ordinal).padStart(3, "0")}.png`,
      contentType: "image/png",
      content,
      pixelWidth: width,
      pixelHeight: height
    };
  });

  return { resources, totalBytes };
}

/**
 * 校验捕获计划原始结构并打包为完整 `PreparedDocxMedia`。
 */
export function buildPreparedDocxMedia(
  rawPlan: unknown,
  captures: readonly DocxMediaCaptureEntry[] | ReadonlyMap<string, Uint8Array>,
  documentWarnings: readonly string[] = []
): PreparedDocxMedia {
  const parsedPlan = docxMediaCapturePlanSchema.safeParse(rawPlan);
  if (!parsedPlan.success) {
    const detail = parsedPlan.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    throw new Error(`DOCX 媒体捕获计划无效${detail ? `（${detail}）` : ""}`);
  }
  const { resources, totalBytes } = validateAndPackDocxMediaCaptures(parsedPlan.data, captures);
  return {
    resources,
    echartsErrors: parsedPlan.data.echartsErrors,
    mermaidErrors: parsedPlan.data.mermaidErrors,
    warnings: [
      ...documentWarnings,
      ...parsedPlan.data.echartsErrors,
      ...parsedPlan.data.mermaidErrors
    ],
    totalBytes,
    documentLayout: parsedPlan.data.documentLayout ?? { tables: [] }
  };
}

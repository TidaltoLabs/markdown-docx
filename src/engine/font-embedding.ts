import { createHash } from "node:crypto";
import {
  normalizeSfntWeightClass,
  readSfntFontMetadata,
  resolveFontEmbeddingPermission,
  type FontEmbeddingPermission,
  type SfntFontMetadata
} from "@tidaltolabs/markdown-font-pack/inspector";
import {
  MAXIMUM_DOCX_FONT_FACE_COUNT,
  MAXIMUM_DOCX_FONT_SOURCE_BYTES,
  MAXIMUM_DOCX_FONT_TOTAL_SOURCE_BYTES
} from "../config/index.js";
import fontverter from "fontverter";

export { readSfntFontMetadata, resolveFontEmbeddingPermission };
export type { SfntFontMetadata };
export type DocxFontEmbeddingPermission = FontEmbeddingPermission;

export const MAXIMUM_DOCX_FONT_SFNT_BYTES = 16 * 1024 * 1024;
export const MAXIMUM_DOCX_FONT_TOTAL_SFNT_BYTES =
  48 * 1024 * 1024;
const MAXIMUM_FONT_CONVERSION_CACHE_ENTRIES = 8;
const fontConversionCache = new Map<
  string,
  Promise<Uint8Array>
>();
let fontConversionQueue = Promise.resolve();

export type DocxFontStyle = "normal" | "italic";

export interface DocxFontSource {
  family: string;
  aliases: string[];
  source: string;
  weight: number;
  style: DocxFontStyle;
  license?: string | undefined;
  content: Uint8Array;
}

export interface PreparedDocxFont {
  source: DocxFontSource;
  metadata: SfntFontMetadata;
  sfnt: Uint8Array;
  fingerprint: string;
}

export interface ObfuscatedDocxFont {
  content: Uint8Array;
  fontKey: string;
  partName: string;
}

export async function prepareDocxFont(
  source: DocxFontSource
): Promise<PreparedDocxFont> {
  if (
    source.content.byteLength < 32 ||
    source.content.byteLength > MAXIMUM_DOCX_FONT_SOURCE_BYTES
  ) {
    throw new Error(`字体资源大小无效：${source.source}`);
  }
  const sourceFingerprint = createHash("sha256")
    .update(source.content)
    .digest("hex");
  let conversion = fontConversionCache.get(sourceFingerprint);
  if (!conversion) {
    if (
      fontConversionCache.size >=
      MAXIMUM_FONT_CONVERSION_CACHE_ENTRIES
    ) {
      const oldest = fontConversionCache.keys().next().value;
      if (oldest !== undefined) {
        fontConversionCache.delete(oldest);
      }
    }
    const sourceContent = Buffer.from(source.content);
    conversion = fontConversionQueue
      .then(() => fontverter.convert(sourceContent, "sfnt"))
      .then((converted) => {
        if (
          converted.byteLength < 32 ||
          converted.byteLength > MAXIMUM_DOCX_FONT_SFNT_BYTES
        ) {
          throw new Error(
            `字体解码后大小超过限制：${source.source}`
          );
        }
        return new Uint8Array(converted);
      });
    fontConversionQueue = conversion.then(
      () => undefined,
      () => undefined
    );
    fontConversionCache.set(sourceFingerprint, conversion);
    void conversion.catch(() => {
      if (
        fontConversionCache.get(sourceFingerprint) === conversion
      ) {
        fontConversionCache.delete(sourceFingerprint);
      }
    });
  }
  const sfnt = (await conversion).slice();
  normalizeSfntWeightClass(sfnt, source.weight);
  const metadata = readSfntFontMetadata(sfnt);
  if (metadata.weightClass !== source.weight) {
    throw new Error(
      `字体内部权重 ${metadata.weightClass} 与声明权重 ${source.weight} 不一致`
    );
  }
  const fingerprint = createHash("sha256")
    .update(sfnt)
    .digest("hex");
  return {
    source,
    metadata,
    sfnt,
    fingerprint
  };
}

export async function prepareDocxFonts(
  sources: readonly DocxFontSource[]
) {
  if (sources.length > MAXIMUM_DOCX_FONT_FACE_COUNT) {
    throw new Error("DOCX 字体字形面数量超过限制");
  }
  const totalSourceBytes = sources.reduce(
    (total, source) => total + source.content.byteLength,
    0
  );
  if (totalSourceBytes > MAXIMUM_DOCX_FONT_TOTAL_SOURCE_BYTES) {
    throw new Error("DOCX 字体资源总大小超过限制");
  }
  const fonts = await Promise.all(sources.map(prepareDocxFont));
  const totalSfntBytes = fonts.reduce(
    (total, font) => total + font.sfnt.byteLength,
    0
  );
  if (totalSfntBytes > MAXIMUM_DOCX_FONT_TOTAL_SFNT_BYTES) {
    throw new Error("DOCX 字体解码后总大小超过限制");
  }
  return fonts;
}

function formatGuid(bytes: Uint8Array) {
  const hex = Buffer.from(bytes).toString("hex").toUpperCase();
  return `{${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(
    12,
    16
  )}-${hex.slice(16, 20)}-${hex.slice(20)}}`;
}

function fontKeyBytes(fontKey: string) {
  const hex = fontKey.replace(/[{}-]/gu, "");
  if (!/^[0-9a-f]{32}$/iu.test(hex)) {
    throw new Error("DOCX 字体混淆键无效");
  }
  return Uint8Array.from(
    Array.from({ length: 16 }, (_, index) =>
      Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
    )
  ).reverse();
}

export function xorDocxFont(
  content: Uint8Array,
  fontKey: string
) {
  if (content.byteLength < 32) {
    throw new Error("待混淆字体内容不足 32 字节");
  }
  const result = content.slice();
  const key = fontKeyBytes(fontKey);
  for (let index = 0; index < 32; index += 1) {
    result[index] =
      (result[index] ?? 0) ^ (key[index % key.length] ?? 0);
  }
  return result;
}

export function obfuscateDocxFont(
  font: PreparedDocxFont
): ObfuscatedDocxFont {
  const keyBytes = createHash("sha256")
    .update(font.sfnt)
    .update("\0", "utf8")
    .update(font.source.family, "utf8")
    .update("\0", "utf8")
    .update(String(font.source.weight), "utf8")
    .update("\0", "utf8")
    .update(font.source.style, "utf8")
    .digest()
    .subarray(0, 16);
  keyBytes[6] = ((keyBytes[6] ?? 0) & 0x0f) | 0x40;
  keyBytes[8] = ((keyBytes[8] ?? 0) & 0x3f) | 0x80;
  const fontKey = formatGuid(keyBytes);
  const partStem = fontKey.slice(1, -1).toLowerCase();
  return {
    content: xorDocxFont(font.sfnt, fontKey),
    fontKey,
    partName: `word/fonts/${partStem}.odttf`
  };
}

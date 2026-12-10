/**
 * DOCX 主题字体与主题样式清单扩展 Schema：
 * 在 `@tidaltolabs/markdown-document/config` 通用 `themeManifestSchema` 基础上，
 * 增量声明 `docxFonts` 与 `docxStyle` 字段。
 */
import { z } from "zod";
import {
  THEME_MANIFEST_VERSION,
  themeCategorySchema,
  themeFeatureSchema,
  themeManifestSchema as baseThemeManifestSchema,
  type ThemeCategory,
  type ThemeFeature
} from "@tidaltolabs/markdown-document/config";
import { docxThemeStyleSchema } from "./docx-style.js";

export {
  THEME_MANIFEST_VERSION,
  themeCategorySchema,
  themeFeatureSchema,
  type ThemeCategory,
  type ThemeFeature
};

export const MAXIMUM_DOCX_FONT_FACE_COUNT = 16;
export const MAXIMUM_DOCX_FONT_SOURCE_BYTES = 16 * 1024 * 1024;
export const MAXIMUM_DOCX_FONT_TOTAL_SOURCE_BYTES =
  48 * 1024 * 1024;

const docxFontNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(
    /^[\p{L}\p{N}\s._-]+$/u,
    "DOCX 字体名称包含不支持的字符"
  );

const docxFontSourceSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      !value.includes("\0") &&
      !value.startsWith("/") &&
      !value.startsWith("\\") &&
      !/^[a-z]:[\\/]/iu.test(value) &&
      !/^(?:https?:)?\/\//iu.test(value) &&
      !value
        .replace(/^theme-shared:/u, "")
        .split(/[\\/]/u)
        .includes(".."),
    "DOCX 字体资源路径不安全"
  )
  .refine(
    (value) => /\.(?:otf|ttf|woff2?)$/iu.test(value),
    "DOCX 字体资源格式必须为 OTF、TTF、WOFF 或 WOFF2"
  );

export const docxFontFaceSchema = z.object({
  family: docxFontNameSchema,
  aliases: z
    .array(docxFontNameSchema)
    .max(16)
    .default([]),
  source: docxFontSourceSchema,
  weight: z
    .number()
    .int()
    .min(100)
    .max(900)
    .multipleOf(100)
    .default(400),
  style: z.enum(["normal", "italic"]).default("normal"),
  license: z.string().trim().min(1).max(200)
});

export const docxFontManifestSchema = z.object({
  faces: z
    .array(docxFontFaceSchema)
    .min(1)
    .max(MAXIMUM_DOCX_FONT_FACE_COUNT)
});

export type DocxFontFace = z.infer<typeof docxFontFaceSchema>;
export type DocxFontManifest = z.infer<
  typeof docxFontManifestSchema
>;

/** 扩展后的完整主题清单契约（含 DOCX 字体包与样式配置） */
export const docxThemeManifestSchema = baseThemeManifestSchema.extend({
  docxFonts: docxFontManifestSchema.optional(),
  docxStyle: docxThemeStyleSchema.optional()
});

export type DocxThemeManifest = z.infer<typeof docxThemeManifestSchema>;

/** 与上游 `MorphDoc` 引擎源码兼容的类型/Schema 别名 */
export const themeManifestSchema = docxThemeManifestSchema;
export type ThemeManifest = DocxThemeManifest;

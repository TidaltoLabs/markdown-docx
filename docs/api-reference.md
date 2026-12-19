# markdown-docx 完整 API 与参数参考

本文档汇总 `@tidaltolabs/markdown-docx@0.8.1` 各子入口的核心常量阈值、Schema、类与转换后处理函数（`0.8.1` 中 `DocxFontSource.license` 为可选 `string | undefined`）。

---

## 1. 协议与阈值常量 (`@tidaltolabs/markdown-docx/config`)

| 常量名 | 精确值 | 说明 |
|---|---|---|
| `DOCX_PANDOC_VERSION` | `"3.9.0.2"` | 强绑定的 Pandoc 主版本 |
| `DOCX_MIME_TYPE` | `"application/vnd.openxmlformats-officedocument.wordprocessingml.document"` | 标准 DOCX MIME 类型 |
| `DOCX_FILE_EXTENSION` | `".docx"` | 默认导出扩展名 |
| `MAXIMUM_DOCX_MARKDOWN_LENGTH` | `1_500_000` | 单次转换允许的最大 Markdown 字符数 |
| `MAXIMUM_DOCX_FILE_NAME_LENGTH` | `500` | 文件名长度上限 |
| `MAXIMUM_DOCX_RESOURCE_COUNT` / `MEDIA_COUNT` | `50` / `100` | 单文档外部资源/多媒体计数上限 |
| `DOCX_MEDIA_RASTER_DPI` / `CSS_DPI` | `300` / `96` | PNG 截图默认打印 DPI 与 CSS DPI 基准 |
| `MAXIMUM_DOCX_MEDIA_EDGE_PIXELS` / `PIXELS` | `4_096` / `16_000_000` | 单图最大边长与总像素上限 |
| `MAXIMUM_DOCX_MEDIA_BYTES` / `TOTAL_MEDIA_BYTES` | `8 MiB` / `30 MiB` | 单图片与总媒体输入体积上限 |
| `MAXIMUM_DOCX_OUTPUT_BYTES` | `64 MiB` | 生成 DOCX 文件最大允许字节 |
| `MAXIMUM_DOCX_FONT_FACE_COUNT` / `SOURCE_BYTES` | `16` / `16 MiB` | 单文档可嵌入字面与单字体文件上限 |

核心 Zod Schema：`docxExportRequestSchema`、`docxCapabilitySchema`、`docxThemeStyleSchema`、`docxDocumentLayoutPlanSchema`、`docxMediaCapturePlanSchema`、`docxExportErrorResponseSchema`；辅助：`createDocxFileName(fileName)`。

---

## 2. CSS 主题探针与 Token 映射 (`@tidaltolabs/markdown-docx/theme`)

- **样式槽与归一化**：`DOCX_STYLE_SLOTS` / `DOCX_STYLE_SLOT_NAMES`、`resolveDocxThemeTokens(options)`、`normalizeDocxThemeMappingConfig`、`createDocxThemeStyleFingerprint`、`DocxThemeStyleSnapshotCache`。
- **探针与运行时采集**：`createDocxStyleProbeMarkup()`、`validateDocxStyleProbeMarkup`、`collectDocxThemeStyleSnapshot`、`createDocxThemeStyleCaptureScript`、`parseDocxThemeStyleRuntimeCapture`。
- **CSS 换算器**：`parseCssLengthToPt`、`parseCssColor`、`parseCssFontFamilies`、`parseCssBorder`、`millimetersToPoints`、`roundDocxValue`。

---

## 3. 核心转换引擎、OOXML 与字体 (`@tidaltolabs/markdown-docx/engine`)

- **Pandoc 运行时与转换器**：
  - `PandocRuntime` / `probePandocRuntime` / `PandocRuntimeUnavailableError`
  - `PandocDocxConverter` / `PandocDocxConversionError` / `getDefaultLuaFilterUrl()` / `runPandocProcess`
- **动态参考模板与结构规划**：
  - `createDynamicReferenceDocx`、`createDynamicReferenceCacheKey`、`resolveReferencePageOptions`、`createPandocStructurePlan`、`preparePandocMedia`（常量 `DOCX_MEDIA_BINDING_PREFIX = "morphdoc-media:"`）。
- **TrueType 字体检视与混淆嵌入**：
  - `readSfntFontMetadata`、`prepareDocxFont` / `prepareDocxFonts`（`@tidaltolabs/markdown-font-pack/builder` 按需调用 `prepareDocxFonts` 验证字体权限与 SFNT `OS/2`、`name`、`post` 表完整性）、`resolveFontEmbeddingPermission`、`obfuscateDocxFont` / `xorDocxFont`、`embedFontsInGeneratedDocx`。
- **OOXML XML 工具与验收**：
  - `finalizeGeneratedDocxStructure`、`transformStylesXml` / `transformFontTableXml` / `transformDocumentSectionXml` / `transformSettingsXml`、`createHeaderFooterParts`、`validateGeneratedDocx`、`validateDynamicReferenceDocx`、`inspectDocxAcceptance`、`inspectDocxMediaAcceptance`、`inspectDocxPageDecorations`。

---

## 4. 浏览器采集器 (`@tidaltolabs/markdown-docx/browser`)

- `collectDocxTextBlockLayouts`、`collectDocxListItemLayouts`、`collectDocxEmojiRunLayouts`、`collectDocxInlineCodeLayouts`、`collectDocxDocumentLayoutPlan`、`collectPagedDocxTableGeometries`、`mergePagedTableGeometries`、`collectDocxMediaCaptureTargets`、`renderDocxMediaCapturePlan`。

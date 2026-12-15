# markdown-docx 使用指南

本指南介绍 `@tidaltolabs/markdown-docx`（`0.1.1`）如何通过“浏览器样式探针 -> 样式 Token 归一化 -> 动态 `reference.docx` -> Pandoc Lua Filter -> OOXML 结构与字体嵌入后处理”链路将复杂 Markdown 与 ECharts/Mermaid 高保真输出为 `.docx`。

---

## 1. 全链路转换 5 步管线

1. **几何与媒体预采集（`/browser` + `/theme`）**：
   - 将 `createDocxStyleProbeMarkup()` 注入已应用当前 `markdown-themes` 样式的隐藏页面，用 `collectDocxThemeStyleSnapshot()` 抓取全部标准 Word 样式槽（标题、正文、引用、表格、代码块等）的真实计算字体、颜色与字号；
   - 对文档中的 ECharts / Mermaid / 宽表，通过 `collectDocxMediaCapturePlan` & `renderDocxMediaCapturePlan` 以 `DOCX_MEDIA_RASTER_DPI = 300`（`scale ≈ 3.125`）采集高清 PNG 与表格列宽布局。
2. **Token 归一化与指纹缓存（`/theme`）**：
   - `resolveDocxThemeTokens()` 把 CSS 值换算为 Word 物理单位（Half-Points / Twips）；`DocxThemeStyleSnapshotCache` 避免同主题重复探测。
3. **动态参考模板生成与 LRU 缓存（`/engine`）**：
   - `createDynamicReferenceDocx` 根据当前纸张大小、边距、页眉/页脚与样式 Token 生成定制 `reference.docx`（内存缓存最多 32 套模板指纹）。
4. **Pandoc 3.9.0.2 受控执行 + Lua Filter（`/engine`）**：
   - `PandocRuntime` 核验可执行版本匹配 `DOCX_PANDOC_VERSION = "3.9.0.2"`；
   - `PandocDocxConverter.convert(...)` 将安全处理后的资源映射注入环境（`MORPHDOC_DOCX_MEDIA_MAP` / `MORPHDOC_DOCX_STRUCTURE_PLAN`），运行 Pandoc 搭配内置 `docx-media-filter.lua` 生成原始包。
5. **OOXML 后处理与 TrueType 字体安全嵌入（`/engine`）**：
   - `finalizeGeneratedDocxStructure` 修正 WordprocessingML 子元素顺序（确保 Word / WPS 严格合规打开）；
   - `embedFontsInGeneratedDocx` 根据字体许可嵌入位执行 ECMA-376 ODTTF 异或混淆（`obfuscateDocxFont` / `xorDocxFont`）并写入字体表；
   - 运行 `validateGeneratedDocx` 与 `inspectDocxAcceptance` 验收结构完整后返回字节流（严格限制产出大小 `<= 64 MiB`）。

---

## 2. 安全限制与体积防线

`src/config/docx.ts` 与 `src/engine/reference-package.ts` 硬性限制了 Markdown 最大长度（`1,500,000`）、单媒体尺寸（`4,096px` / `16 MP` / `8 MiB`）、最大解压条目（`512`）与压缩炸弹防护，严防恶意 Markdown 导致服务端磁盘/内存耗尽。

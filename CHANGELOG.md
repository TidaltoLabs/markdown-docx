# Changelog

本文件记录 `@tidaltolabs/markdown-docx` 所有用户可感知的变更，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [0.9.2] - 2026-12-26

### 变更
- 随 `markdown-kit v0.9.2` 全 15 仓严格锁步对齐发布（对齐 `@tidaltolabs/markdown-document@0.9.2`、`@tidaltolabs/markdown-html@0.9.2`、`@tidaltolabs/markdown-font-pack@0.9.2`、`@tidaltolabs/paging-engine@0.9.2` 与 `@tidaltolabs/markdown-theme-assets@0.9.2`，无功能行为变更）。

## [0.9.1] - 2026-12-26

### 变更
- 随 `markdown-kit v0.9.1` 全 15 仓严格锁步对齐发布（对齐 `@tidaltolabs/markdown-document@0.9.1`、`@tidaltolabs/markdown-html@0.9.1`、`@tidaltolabs/markdown-font-pack@0.9.1`、`@tidaltolabs/paging-engine@0.9.1` 与 `@tidaltolabs/markdown-theme-assets@0.9.1`，无功能行为变更）。

## [0.9.0] - 2026-12-23

### 新增
- 实现方案 C 分级混合 HTML→DOCX 路由，并在 `docxExportRequestSchema` 与 `PandocDocxConverter` 中暴露 `htmlMode` 开关（`"auto" | "snapshot" | "raw-text"`，默认 `"auto"`）。
- `DocxMediaKind` 与 `docx-media-runtime.ts` / `pandoc-media.ts` 扩展 `"html"` 快照类型，针对富布局、显式渲染围栏、内联 SVG、GitHub README 徽章头及含 `<img>` 表格输出 300 DPI PNG 快照；快照后代严格排除出分页几何与表格几何采集（含 `collectPagedDocxTableGeometries`）。
- 引入按请求随机化的 `snapshotFenceLang` / `MD_DOCX_HTML_SNAPSHOT_CLASS`，将用户伪造的保留围栏降级为纯文本代码围栏，防止伪造快照注入。
- `assets/docx-media-filter.lua` 完整支持三种 `htmlMode` 模式：Class C 保留原生代码块，Class A 渲染高清快照，Class B 语义 HTML 经 `pandoc.read(..., "html")` 与内联 HTML 栈递归转换输出为原生可编辑 Word 表格、段落与行内样式。
- `src/engine/index.ts` 复用导出 `prepareMarkdownForDocxHtml` 等路由工具（去重 `DocxHtmlMode` 类型导出）。
- 新增 `tests/engine/html-routing-docx.test.ts` 与 `tests/engine/deep-docx-html-gate.test.ts`（5 道深度 OOXML 验收门禁：三模式矩阵、分页/连续 DOM 隔离、伪造围栏与 `javascript:` 链接红队、含图表格升级及 30 行长表格）。

### 变更
- 锁步对齐全部 L0/L1/L2 `@tidaltolabs/*@0.9.0` 依赖（含新增 `@tidaltolabs/markdown-html@0.9.0` 与升级 `@tidaltolabs/markdown-document@0.9.0`）。

## [0.8.2] - 2026-12-19

### 变更
- 随 `markdown-kit v0.8.2` 全 14 仓严格锁步对齐发布。

## [0.8.1] - 2026-12-19

- `DocxFontSource.license` 放宽为可选 `string | undefined`，与 `@tidaltolabs/markdown-document/node` 新增的 `ResolvedThemeFontAsset` 在 `exactOptionalPropertyTypes: true` 下 100% 结构兼容。
- 全 14 仓锁步对齐 `v0.8.1`。

## [0.8.0] - 2026-12-19

### 新增
- `./engine` 新增 `readDocxPngDimensions`、`computeDocxContentDimensions`、`validateAndPackDocxMediaCaptures` 与 `buildPreparedDocxMedia`（兼容数组与 `Map` 输入，附加 Zod 错误摘要与边距正值防卫）。
- `./theme`（及根入口）新增 `createExplicitDocxThemeStyleSnapshot` 与 `DocxThemeTokenCoordinator`，统一协调 `explicit` 与浏览器采集双模式与指纹缓存。

### 修复
- `DocxThemeStyleSnapshotCache.invalidate()` 新增代际计数器，防止 in-flight 旧快照在失效后写回缓存。

## [0.7.4] - 2026-12-18

- 补齐 `"sideEffects": false` 声明，对齐全生态 L0/L1/L2 依赖（`markdown-document`、`markdown-font-pack`、`paging-engine`、`markdown-theme-assets`）至 `0.7.4` 并全生态锁步升版至 `0.7.4`。

## [0.7.3] - 2026-12-18

- 同步对齐 L0/L1/L2 生态依赖至 `0.7.3` 并随 `markdown-kit` 全生态锁步升版至 `0.7.3`。

## [0.7.2] - 2026-12-17

- 同步对齐 L0/L1/L2 生态依赖至 `0.7.2` 并随 `markdown-kit` 全生态锁步升版至 `0.7.2`。

## [0.7.1] - 2026-12-17

- 同步对齐 L0/L1/L2 生态依赖并随 `markdown-kit` 全生态锁步升版至 `0.7.1`。

## [0.7.0] - 2026-12-17

- 复用 `@tidaltolabs/markdown-font-pack/inspector` 消除重复 SFNT 元数据解析；将内部临时目录与媒体绑定前缀泛化为 `md-docx-` / `md-docx-media:` 与 `MD_DOCX_*` 环境变量（Lua 过滤器与验收器向后兼容历史 `morphdoc` 前缀/变量）。
- 对齐 L0/L1/L2 `0.7.0` 依赖并全生态锁步统一升版至 `0.7.0`。

## [0.6.0] - 2026-12-15

### 变更

- 随 `markdown-kit` 全生态锁步统一升级版本号至 `0.6.0`。
- 将 `@tidaltolabs/markdown-document` 对齐至 `^0.6.0`，并将 `@tidaltolabs/paging-engine`、`@tidaltolabs/markdown-theme-assets` 升级至 `0.6.0`。

## [0.1.1] - 2026-12-11

### 变更

- 将核心依赖 `@tidaltolabs/markdown-document` 升级至 `^0.2.0`，使浏览器端共享统一的连续/分页双模式运行时，消除下游依赖树重复安装版本。
- 规范 `package.json` 中的 `repository.url` 格式。

## [0.1.0] - 2026-12-10

### 新增

- 从 `MorphDoc` 剥离并发布宿主无关的 Markdown 转高保真 Word (DOCX) 引擎包 `@tidaltolabs/markdown-docx`，提供 `.`、`./config`、`./theme`、`./engine`、`./browser` 及 `./assets/docx-media-filter.lua` 子路径导出。
- `./config`：提供 `docxExportRequestSchema`、`docxStylePresetSchema`、`docxThemeStyleSchema`、`docxThemeManifestSchema`、`docxFontFaceSchema` 等完整 DOCX 配置与布局协议校验。
- `./theme`：提供基于浏览器 DOM / 计算样式的 CSS Token 采集探针与 `normalizer` 主题样式映射引擎，支持 `auto` / `auto-with-overrides` / `explicit` 三种样式模式与缓存指纹。
- `./engine`：提供动态 Reference Docx 构建、WOFF2/OTF/TTF 字体转 SFNT 与 ODTTF 混淆嵌入、页眉页脚与分节控制、文档结构与表格 OOXML 后处理、Pandoc `3.9.0.2` 进程管理与验收器。
- `./browser`：提供通过最小渲染宿主接口 `DocxMediaRenderHost` 解耦的浏览器端图表/图片/表格列宽/文本行断采集引擎。
- 在 `pandoc-runtime.json` 中补齐官方 `linux-arm64` Pandoc `3.9.0.2` 下载地址与 SHA-256 校验和。

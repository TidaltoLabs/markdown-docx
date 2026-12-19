# Roadmap

本文件记录 `@tidaltolabs/markdown-docx` 的架构定位、演进节奏与后续规划。

## 版本规划

- **M01 (`0.1.z`) — 引擎拆仓与独立发版（已完成）**
  - 从 `MorphDoc` 拆出独立、宿主无关的 Markdown 转高保真 DOCX 核心引擎。
  - 暴露 `./config`、`./theme`、`./engine`、`./browser` 与 `./assets/docx-media-filter.lua`。
  - 补全 `linux-arm64` Pandoc 3.9.0.2 SHA256 运行时清单，支撑双架构容器部署。
- **M02 (`0.6.0`–`0.8.1`) — 生态锁步与主题/字体契约对齐（已发布）**
  - 自 `markdown-kit v0.6.0` 起纳入全 14 仓严格锁步发布（当前基线 **`0.8.1`**）。
  - `0.8.1` 放宽 `DocxFontSource.license` 为可选 `string | undefined`，与 `@tidaltolabs/markdown-document/node` `ResolvedThemeFontAsset` 无缝对接。
- **M03 (`0.3.z+`) — Pandoc 运行时演进与生态集成（规划中）**
  - 按需跟踪新版 Pandoc 运行时校验清单。
  - 与 `morphdoc-server` 异步任务管线深度对齐分阶段进度事件。

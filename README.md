# `@tidaltolabs/markdown-docx`

[![CI](https://github.com/TidaltoLabs/markdown-docx/actions/workflows/ci.yml/badge.svg)](https://github.com/TidaltoLabs/markdown-docx/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40tidaltolabs%2Fmarkdown-docx)](https://www.npmjs.com/package/@tidaltolabs/markdown-docx)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

面向结构化 Markdown 文档的高保真 Word（`.docx`）转换核心引擎（当前锁步版本 `0.8.1`）：集成 DOCX 协议安全校验、CSS 主题样式 Token 采集与归一化、动态 `reference.docx` 生成、OOXML XML 精细后处理、TrueType 字体混淆嵌入与 Pandoc `3.9.0.2` 受控运行时管理。

## 多子路径架构

```mermaid
flowchart TB
    Browser["/browser (在渲染页面采集表宽/媒体布局/断点)"] --> Config["/config (Zod 请求/媒体/样式 Schema)"]
    Theme["/theme (CSS 样式探针采集 + Slot Token 归一化)"] --> Engine["/engine (Reference 构建 + Pandoc 3.9.0.2 + OOXML 后处理 + 字体嵌入 + 验收)"]
    Config --> Engine
    FontPack["@tidaltolabs/markdown-font-pack"] -- "静态 TrueType 字体" --> Engine
    Doc["@tidaltolabs/markdown-document (/config)"] --> Engine
```

| 子路径入口 | 适用环境 | 核心职责 |
|---|---|---|
| `@tidaltolabs/markdown-docx` | Node / 通用 | 聚合导出 `config`、`theme` 与 `engine` |
| `@tidaltolabs/markdown-docx/config` | 浏览器 / Node | DOCX 导出请求、媒体布局、样式预设与字体清单 Zod Schema 与限制阈值 |
| `@tidaltolabs/markdown-docx/theme` | 浏览器 / Node | CSS Slot 探针标记生成、ComputedStyle 采集器、Token 归一化与指纹缓存 |
| `@tidaltolabs/markdown-docx/engine` | Node.js | `PandocRuntime`、`PandocDocxConverter`、动态 `reference.docx`、`embedFontsInGeneratedDocx`、OOXML 变换与结构验收 |
| `@tidaltolabs/markdown-docx/browser` | 浏览器 / 无头页 | 采集媒体截图目标、表格物理几何与分页行布局计划（依赖可选 peer `@tidaltolabs/paging-engine`） |
| `@tidaltolabs/markdown-docx/assets/docx-media-filter.lua` | Pandoc | 绑定内置多媒体与占位映射的 Pandoc Lua Filter |

## 安装

```bash
pnpm add @tidaltolabs/markdown-docx@^0.8.1 @tidaltolabs/markdown-document@^0.8.1
# 如需在浏览器帧中使用 ./browser 几何与媒体采集，一并安装当前精确兼容 peer：
pnpm add @tidaltolabs/paging-engine@^0.8.1
```

**外部 Pandoc 运行时要求**：本包不含 Pandoc 二进制（Pandoc 采用 `GPL-2.0-or-later`）。Node.js 调用 `./engine` 执行真实转换时，系统需预装 **`pandoc 3.9.0.2`**（或通过 `DOCX_PANDOC_PATH` 环境变量/容器镜像 `ghcr.io/tidaltolabs/morphdoc-server:full` 提供）。

## 快速上手（Node.js 转换核心示意）

```ts
import {
  PandocRuntime,
  PandocDocxConverter,
  resolveDocxThemeTokens,
  createDocxStyleProbeMarkup,
} from "@tidaltolabs/markdown-docx";

// 1. 探测或绑定受支持的 Pandoc 3.9.0.2 运行时
const runtime = new PandocRuntime();
const status = await runtime.probe();

// 2. 通过 PandocDocxConverter 执行结构化 DOCX 转换（需提供主题 Token、字体源与媒体准备结果）
const converter = new PandocDocxConverter({ runtime });
// const result = await converter.convert(conversionInput);
```

## 文档导航

| 文档 | 内容摘要 | 适用读者 |
|---|---|---|
| [使用指南](docs/guide.md) | 动态 `reference.docx` 生成流、浏览器样式探针采集原理、字体嵌入许可校验与 Pandoc 部署 | Word 导出引擎接入开发者 |
| [完整 API 与参数参考](docs/api-reference.md) | 全部 4 大导出子模块的类、常量阈值（`MAXIMUM_DOCX_*`）、OOXML/Font/Validator 全函数表 | 深度定制与排错研发 |
| [跨仓对接契约](docs/integration.md) | 与 `markdown-document`、`markdown-font-pack`、`paging-engine` 及 `morphdoc-py` 对接说明 | 全栈研发 |

## 本地校验

```bash
pnpm install
pnpm peers check
pnpm run check
```

## 开源许可

本仓库代码基于 [Apache-2.0](./LICENSE) 开源；详见 [NOTICE](./NOTICE)。

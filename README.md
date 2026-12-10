# `@tidaltolabs/markdown-docx`

[![CI](https://github.com/TidaltoLabs/markdown-docx/actions/workflows/ci.yml/badge.svg)](https://github.com/TidaltoLabs/markdown-docx/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40tidaltolabs%2Fmarkdown-docx)](https://www.npmjs.com/package/@tidaltolabs/markdown-docx)

面向结构化 Markdown 文档的高保真 Word（`.docx`）转换核心引擎：包含 DOCX 协议校验、CSS 主题 Token 归一化、动态 `reference.docx` 生成、OOXML 精细后处理、字体嵌入与 Pandoc `3.9.0.2` 运行时管理。

## 安装

```bash
pnpm add @tidaltolabs/markdown-docx @tidaltolabs/markdown-document
```

> 使用 `./browser` 子入口在浏览器/渲染帧中采集媒体与表格布局时，需确保宿主环境中安装有可选同级依赖 `@tidaltolabs/paging-engine`。

## 子路径导出

| 子路径 | 适用环境 | 说明 |
|---|---|---|
| `@tidaltolabs/markdown-docx` | Node / 通用 | 聚合导出 `config`、`theme` 与 `engine` |
| `@tidaltolabs/markdown-docx/config` | 浏览器 / Node | DOCX 导出请求、媒体布局、样式预设与字体清单 Zod Schema |
| `@tidaltolabs/markdown-docx/theme` | 浏览器 / Node | CSS Token 采集器、归一化器、样式指纹缓存 |
| `@tidaltolabs/markdown-docx/engine` | Node | `PandocRuntime`、`PandocDocxConverter`、OOXML 变换、字体嵌入与验收 |
| `@tidaltolabs/markdown-docx/browser` | 浏览器 | 浏览器端媒体、表格几何与行断点采集（`renderDocxMediaCapturePlan` 等） |
| `@tidaltolabs/markdown-docx/assets/docx-media-filter.lua` | Pandoc | 供外部打包或运行时定位的 Pandoc Lua Filter 资产 |

## 外部运行时声明

本 npm 包不包含 Pandoc 二进制文件（Pandoc 遵循 `GPL-2.0-or-later`）。在 Node.js 中调用 `./engine` 执行真实转换时，系统需要预先安装 `pandoc 3.9.0.2`（或通过 `DOCX_PANDOC_PATH` 指定可执行文件路径，或使用内置 Pandoc 的 `ghcr.io/tidaltolabs/morphdoc-server:full` 容器镜像）。

## 开发与校验

```bash
pnpm install
pnpm peers check
pnpm run check
```

## 开源许可

本仓库代码基于 [Apache-2.0](./LICENSE) 开源；详见 [NOTICE](./NOTICE)。

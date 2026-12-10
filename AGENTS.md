# AGENTS.md

本文件适用于 `TidaltoLabs/markdown-docx` 仓库根目录及其所有子目录。`CLAUDE.md` 为指向本文件的相对软链接。

## 1. 语言与代码规范

- 所有文档、提交说明、进度汇报与代码注释（文件头、类/接口、函数/方法 JSDoc、行内复杂逻辑）强制使用**简体中文**（标识符、命令、提交前缀除外）。
- Mermaid 图表中的中文标题和节点文字必须使用英文双引号包裹。
- 提交前缀使用标准英文（`feat:` / `fix:` / `docs:` / `chore:`），正文使用简体中文。

## 2. 栈约束与工程边界

- **运行时**：Node.js `>=22.0.0`（CI 与 `.nvmrc` 锁定 `26.13.1`）、TypeScript strict 模式（`NodeNext` ESM + `resolveJsonModule`）、pnpm。
- **生态依赖**：消费 `@tidaltolabs/markdown-document` 与 `@tidaltolabs/paging-engine`（可选 peerDependency，仅 `./browser` 使用）；严禁在 `dependencies` / `devDependencies` 中引用具体产品宿主（如 `MorphDoc`、`morphdoc-server`）。
- **单包多入口**：对外暴露 `.`、`./config`、`./theme`、`./engine`、`./browser` 与 `./assets/docx-media-filter.lua`，严格隔离纯 Schema、Node 引擎/Pandoc 调用与浏览器 DOM 布局采样代码。
- **Pandoc 外部隔离**：npm 包绝不内嵌 GPL 二进制；仅通过 `pandoc-runtime.json` 维护受校验版本清单与独立子进程调用协议。

## 3. 明确不做的事（能力边界）

1. **不做 HTTP 服务、并发队列与异步任务调度**：全部归 `morphdoc-server`。
2. **不做 Playwright / Electron 浏览器驱动管理**：浏览器实例启动与 CDP 截图由调用方注入适配器实现。
3. **不做桌面端字体安装包配方构建**：产品级字体打包器归 `MorphDoc`。

## 4. 验收门禁（可判真伪）

1. `[ ]` `pnpm peers check` 零未满足依赖；
2. `[ ]` `pnpm run check`（`build` + `typecheck` + `test:coverage`）全部通过；
3. `[ ]` `pnpm pack` 产物经 `.github/scripts/check-tarball.mjs` 独立消费端校验全部导出与 `assets/docx-media-filter.lua` 可解析。

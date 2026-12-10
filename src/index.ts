/**
 * `@tidaltolabs/markdown-docx` 主入口：
 * 聚合导出 DOCX 协议配置、主题样式引擎与 Pandoc/OOXML 转换引擎。
 * 浏览器端采集能力请由 `@tidaltolabs/markdown-docx/browser` 子入口按需引入。
 */
export * from "./config/index.js";
export * from "./theme/index.js";
export * from "./engine/index.js";

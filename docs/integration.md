# markdown-docx 跨仓对接与集成契约

`@tidaltolabs/markdown-docx` 横向协同 `markdown-document`、`markdown-font-pack`、`paging-engine` 与 `morphdoc-py`，把 Web 端所见即所得排版精确翻译为可二次编辑的标准 Word 文档。

---

## 1. 上下游协作关系

```mermaid
flowchart LR
    MD["@tidaltolabs/markdown-document (/config)"] -- "ExportConfig / Metadata / SemanticModel" --> Engine["@tidaltolabs/markdown-docx (/engine)"]
    FP["@tidaltolabs/markdown-font-pack"] -- "TrueType 文件 -> embedFontsInGeneratedDocx" --> Engine
    FP -- "校验期复用 prepareDocxFonts" --> Engine
    PE["@tidaltolabs/paging-engine"] -- "可选 peer 协助表格几何采集" --> BR["@tidaltolabs/markdown-docx (/browser)"]
    BR -- "DocxDocumentLayoutPlan + 300 DPI PNG" --> Engine
    Engine -- "PK\\x03\\x04 DOCX 字节" --> PY["morphdoc-py (render_docx_artifact)"]
```

---

## 2. 核心对接约定

1. **与 `@tidaltolabs/markdown-font-pack` 双向复用**：
   - 运行期：宿主用 `discoverFontPacks` / `resolveFontPackFaces` 找到字体包内的 `face.docx` TrueType 路径并传入 `PandocDocxConverter`。
   - 打包构建期：`markdown-font-pack/builder` 会按需解析 `@tidaltolabs/markdown-docx/engine` 的 `prepareDocxFonts`，验证 TrueType 字体的嵌入许可位与 `OS/2`/`name`/`post` 表是否健全。
2. **与 `@tidaltolabs/markdown-document` 共享配置规范**：
   - 不要独立拼装纸张长宽与页边距，直接透传 `markdown-document/config` 的 `ExportConfig` 与 `SemanticDocumentModel`，保证 PDF 与 DOCX 输出页边距和章节等级一致。
3. **与 Python `morphdoc-py` 对接**：
   - `MorphdocClient.render_docx_artifact(request)` 调用 `morphdoc-server` `/api/v1/render/docx`，后者底层由 `PandocDocxConverter` 执行输出，并在 `morphdoc-py` 侧完成 OOXML ZIP `PK\x03\x04` 魔数强验证返回给调用方。

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DOCX_PANDOC_VERSION,
  createDocxFileName,
  docxThemeManifestSchema,
  themeManifestSchema
} from "../src/config/index.js";
import {
  findPandocRuntimeArtifact,
  getDefaultLuaFilterUrl,
  pandocRuntimeManifest
} from "../src/engine/index.js";

describe("markdown-docx 配置与运行时清单", () => {
  it("支持扩展 DOCX 字体包与样式清单并拦截不安全路径", () => {
    expect(themeManifestSchema).toBe(docxThemeManifestSchema);
    const parsed = docxThemeManifestSchema.parse({
      manifestVersion: 1,
      id: "formal-report",
      name: "正式报告",
      version: "1.0.0",
      description: "测试主题",
      author: "TidaltoLabs",
      license: "Apache-2.0",
      entry: "theme.css",
      domPreset: "generic",
      defaultFontSize: "14px",
      supportedFeatures: ["code", "table"],
      bundled: true,
      docxFonts: {
        faces: [
          {
            family: "FandolSong",
            source: "theme-shared:official-fonts/FandolSong-Regular.woff2",
            license: "GPL-3.0-with-font-exception"
          }
        ]
      },
      docxStyle: {
        mode: "auto-with-overrides",
        basePreset: "formal"
      }
    });
    expect(parsed.docxFonts?.faces).toHaveLength(1);

    expect(() =>
      docxThemeManifestSchema.parse({
        manifestVersion: 1,
        id: "bad-font",
        name: "Bad",
        version: "1.0.0",
        description: "",
        author: "A",
        license: "MIT",
        entry: "theme.css",
        domPreset: "generic",
        defaultFontSize: "14px",
        supportedFeatures: [],
        docxFonts: {
          faces: [
            {
              family: "Bad",
              source: "../secret/font.ttf",
              license: "MIT"
            }
          ]
        }
      })
    ).toThrow();
  });

  it("清洗 DOCX 文件名并校验双架构 Linux Pandoc 清单与 Lua Filter", () => {
    expect(createDocxFileName("dir/报告:v1.md")).toBe("报告_v1.docx");
    expect(createDocxFileName("")).toBe("文档.docx");
    expect(pandocRuntimeManifest.version).toBe(DOCX_PANDOC_VERSION);

    const linuxX64 = findPandocRuntimeArtifact("linux", "x64");
    const linuxArm64 = findPandocRuntimeArtifact("linux", "arm64");
    expect(linuxX64?.sha256).toHaveLength(64);
    expect(linuxArm64?.sha256).toHaveLength(64);
    expect(linuxArm64?.downloadUrl).toContain("linux-arm64.tar.gz");

    expect(existsSync(getDefaultLuaFilterUrl())).toBe(true);
  });
});

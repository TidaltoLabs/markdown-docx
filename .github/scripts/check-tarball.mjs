/**
 * npm 发布包（.tgz）真实消费者冒烟验证脚本：
 * 在完全隔离的临时目录中安装本地打包的 `.tgz`，依次验证全部子路径导出与 Lua Filter 资产是否完整可用。
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [archive] = process.argv.slice(2);
if (!archive) {
  throw new Error("请指定待验证的 npm 压缩包路径");
}

const consumer = mkdtempSync(join(tmpdir(), "markdown-docx-consumer-"));
try {
  writeFileSync(
    join(consumer, "package.json"),
    '{"private":true,"type":"module"}\n',
    "utf8"
  );
  execFileSync("pnpm", ["add", "--ignore-scripts", resolve(archive)], {
    cwd: consumer,
    stdio: "inherit"
  });

  execFileSync(process.execPath, ["--input-type=module", "-"], {
    cwd: consumer,
    stdio: ["pipe", "inherit", "inherit"],
    input: `
      import assert from "node:assert/strict";
      import { existsSync } from "node:fs";
      import { createRequire } from "node:module";
      import {
        DOCX_PANDOC_VERSION,
        PandocDocxConverter,
        normalizeDocxThemeMappingConfig
      } from "@tidaltolabs/markdown-docx";
      import {
        docxExportRequestSchema,
        docxThemeManifestSchema
      } from "@tidaltolabs/markdown-docx/config";
      import {
        collectDocxThemeStyleSnapshot,
        resolveDocxThemeTokens
      } from "@tidaltolabs/markdown-docx/theme";
      import {
        PandocRuntime,
        findPandocRuntimeArtifact,
        getDefaultLuaFilterUrl
      } from "@tidaltolabs/markdown-docx/engine";
      import {
        collectDocxMediaCaptureTargets,
        renderDocxMediaCapturePlan
      } from "@tidaltolabs/markdown-docx/browser";

      const require = createRequire(import.meta.url);
      assert.equal(DOCX_PANDOC_VERSION, "3.9.0.2");
      assert.equal(typeof docxExportRequestSchema.parse, "function");
      assert.equal(typeof docxThemeManifestSchema.parse, "function");
      assert.equal(typeof normalizeDocxThemeMappingConfig, "function");
      assert.equal(typeof collectDocxThemeStyleSnapshot, "function");
      assert.equal(typeof resolveDocxThemeTokens, "function");
      assert.equal(typeof PandocDocxConverter, "function");
      assert.equal(typeof PandocRuntime, "function");
      assert.ok(findPandocRuntimeArtifact("linux", "x64"));
      assert.ok(findPandocRuntimeArtifact("linux", "arm64"));
      assert.ok(existsSync(getDefaultLuaFilterUrl()));
      assert.ok(existsSync(require.resolve("@tidaltolabs/markdown-docx/assets/docx-media-filter.lua")));
      assert.equal(typeof collectDocxMediaCaptureTargets, "function");
      assert.equal(typeof renderDocxMediaCapturePlan, "function");
    `
  });

  console.log("已从 npm 压缩包验证 @tidaltolabs/markdown-docx 全部子路径导出与 Lua Filter");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}

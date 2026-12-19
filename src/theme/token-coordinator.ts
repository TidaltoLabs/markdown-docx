/**
 * DOCX 主题 Token 协调器：
 * 整合 `DocxThemeStyleSnapshotCache` 与显式/浏览器双模式 Token 解析，
 * 宿主只需注入薄 `DocxThemeStyleCaptureAdapter` 端口即可复用完整的指纹计算、缓存与诊断汇总。
 */
import type { ThemeManifest } from "../config/index.js";
import { normalizeDocxThemeMappingConfig } from "./configuration.js";
import { createDocxThemeStyleFingerprint } from "./fingerprint.js";
import { resolveDocxThemeTokens } from "./normalizer.js";
import type { DocxThemeStyleCaptureAdapter } from "./runtime.js";
import { DOCX_STYLE_SLOTS } from "./slots.js";
import type { DocxThemeStyleSnapshot } from "./snapshot.js";
import {
  DocxThemeStyleSnapshotCache,
  type DocxThemeStyleSnapshotCacheOptions
} from "./snapshot-cache.js";
import type { DocxThemeTokenSet } from "./tokens.js";

/** 准备完成的 DOCX 主题 Token 与警告集合 */
export interface PreparedDocxThemeTokens {
  tokens: DocxThemeTokenSet;
  warnings: string[];
}

/** 主题 Token 准备输入参数 */
export interface DocxThemeTokenPrepareInput {
  themeManifest: ThemeManifest;
  themeCss: string;
  /** 可选覆盖全局共享语法高亮 CSS（拼在主题 CSS 之前计算指纹与抓取样式） */
  sharedHighlightCss?: string | undefined;
  signal?: AbortSignal | undefined;
}

/** 构造 `DocxThemeTokenCoordinator` 的可选项 */
export interface DocxThemeTokenCoordinatorOptions extends DocxThemeStyleSnapshotCacheOptions {
  /** 默认前置共享高亮 CSS（例如 `SHARED_HIGHLIGHT_CSS`） */
  defaultSharedHighlightCss?: string | undefined;
}

/**
 * 构造 `mode === "explicit"` 模式下使用的空计算样式快照，跳过浏览器探测。
 */
export function createExplicitDocxThemeStyleSnapshot(
  themeId: string,
  themeFingerprint: string
): DocxThemeStyleSnapshot {
  return {
    schemaVersion: 1,
    themeId,
    themeFingerprint,
    viewport: {
      widthPx: 794,
      heightPx: 1123,
      deviceScaleFactor: 1
    },
    rootFontSizePx: 16,
    slots: DOCX_STYLE_SLOTS.map(({ name }) => ({
      slot: name,
      matched: false
    }))
  };
}

/**
 * 协调 DOCX 主题 CSS Token 采集、指纹缓存与归一化解析。
 */
export class DocxThemeTokenCoordinator {
  private readonly snapshots: DocxThemeStyleSnapshotCache;
  private readonly defaultSharedHighlightCss: string;

  constructor(
    private readonly adapter: DocxThemeStyleCaptureAdapter,
    options: DocxThemeTokenCoordinatorOptions = {}
  ) {
    this.snapshots = new DocxThemeStyleSnapshotCache(adapter, options);
    this.defaultSharedHighlightCss = options.defaultSharedHighlightCss ?? "";
  }

  /** 按主题清单与 CSS 准备归一化后的 `DocxThemeTokenSet` 及非 info 级诊断警告 */
  async prepare(input: DocxThemeTokenPrepareInput): Promise<PreparedDocxThemeTokens> {
    input.signal?.throwIfAborted();
    const config = normalizeDocxThemeMappingConfig(input.themeManifest);
    const prefixCss = input.sharedHighlightCss ?? this.defaultSharedHighlightCss;
    const combinedCss = prefixCss ? `${prefixCss}\n${input.themeCss}` : input.themeCss;
    const themeFingerprint = await createDocxThemeStyleFingerprint(
      input.themeManifest.id,
      combinedCss
    );
    input.signal?.throwIfAborted();
    const snapshot =
      config.mode === "explicit"
        ? createExplicitDocxThemeStyleSnapshot(input.themeManifest.id, themeFingerprint)
        : await this.snapshots.capture(
            {
              themeId: input.themeManifest.id,
              themeFingerprint,
              themeCss: combinedCss,
              baseUrl: this.adapter.themeStyleBaseUrl
            },
            input.signal
          );
    const tokens = resolveDocxThemeTokens({ snapshot, config });
    return {
      tokens,
      warnings: tokens.diagnostics
        .filter((diagnostic) => diagnostic.severity !== "info")
        .map((diagnostic) => diagnostic.message)
    };
  }

  /** 失效指定主题或全部缓存快照 */
  invalidate(themeId?: string): void {
    this.snapshots.invalidate(themeId);
  }

  /** 当前已缓存的快照数量 */
  get size(): number {
    return this.snapshots.size;
  }
}

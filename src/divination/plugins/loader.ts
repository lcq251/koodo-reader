import CryptoJS from "crypto-js";
import JSZip from "jszip";
import React from "react";
import type { PluginManifest, PluginModule, PluginRecord } from "./types";

// 首行清单注释：// @koodo-plugin {"key":...,"name":...,"version":...}
const MANIFEST_RE = /^\s*\/\/\s*@koodo-plugin\s*(\{.*\})\s*$/;

function parseManifestJson(text: string): PluginManifest {
  let obj: any;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new Error("Invalid manifest JSON: " + (e as Error).message);
  }
  if (!obj || typeof obj !== "object") {
    throw new Error("Manifest must be a JSON object");
  }
  if (typeof obj.key !== "string" || typeof obj.name !== "string" || typeof obj.version !== "string") {
    throw new Error('Manifest must include "key", "name" and "version"');
  }
  return obj as PluginManifest;
}

/**
 * 解析插件源码，支持两种格式：
 *   A. 单文件 JS —— 首行 `// @koodo-plugin {...}` 清单注释 + 正文
 *   B. JSON —— `{"manifest": {...}, "script": "..."}`（也兼容清单字段与 script 平铺）
 * 安装时只读清单，不执行代码。
 */
export function parsePluginSource(text: string): { manifest: PluginManifest; script: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Plugin source is empty");
  }
  // JSON 格式
  if (trimmed.startsWith("{")) {
    let parsed: any;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      throw new Error("Invalid JSON plugin: " + (e as Error).message);
    }
    if (parsed && parsed.manifest && typeof parsed.script === "string") {
      return {
        manifest: parseManifestJson(JSON.stringify(parsed.manifest)),
        script: parsed.script,
      };
    }
    if (parsed && typeof parsed.script === "string") {
      const { script, ...rest } = parsed;
      return { manifest: parseManifestJson(JSON.stringify(rest)), script };
    }
    throw new Error("Invalid JSON plugin: expected { manifest, script }");
  }
  // 单文件 JS：首行清单注释
  const lines = text.split("\n");
  const first = lines[0] ?? "";
  const m = first.match(MANIFEST_RE);
  if (!m) {
    throw new Error('Plugin source must start with "// @koodo-plugin {...}" or be a JSON object');
  }
  const manifest = parseManifestJson(m[1]);
  const script = lines.slice(1).join("\n");
  return { manifest, script };
}

/** 语法检查：只构造不调用，暴露语法错误 */
export function validatePluginScript(script: string): void {
  try {
    // eslint-disable-next-line no-new-func
    new Function(script);
  } catch (e) {
    throw new Error("Plugin script has a syntax error: " + (e as Error).message);
  }
}

/** 脚本 SHA256 */
export function hashScript(script: string): string {
  return CryptoJS.SHA256(script).toString();
}

/** 安装链路：解析 → 语法校验 → 哈希 → 生成落库记录 */
export function installPluginSource(text: string, filename = ""): PluginRecord {
  const { manifest, script } = parsePluginSource(text);
  validatePluginScript(script);
  return {
    manifest,
    script,
    sha256: hashScript(script),
    installedAt: Date.now(),
    builtin: false,
  };
}

/**
 * .kprp 打包插件：zip 内含 manifest.json（字段 id/name/version/icon/description/...）
 * 与 index.js（CommonJS，`exports.default = React组件`，依赖全局 React）。
 * 解析时把 id 映射为内部 key，脚本原样存下（format: "kprp"）。
 */
export async function parseKprpPackage(
  buffer: ArrayBuffer
): Promise<{
  manifest: PluginManifest;
  script: string;
  format: "koodo" | "kprp";
  data?: Record<string, string>;
}> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (e) {
    throw new Error("Invalid .kprp package (not a zip): " + (e as Error).message);
  }
  const manifestFile = zip.file("manifest.json");
  const scriptFile = zip.file("index.js");
  if (!manifestFile || !scriptFile) {
    throw new Error('.kprp package must contain "manifest.json" and "index.js"');
  }
  const manifestRaw = await manifestFile.async("string");
  let m: any;
  try {
    m = JSON.parse(manifestRaw);
  } catch (e) {
    throw new Error("Invalid manifest.json: " + (e as Error).message);
  }
  if (!m || typeof m.id !== "string" || typeof m.name !== "string" || typeof m.version !== "string") {
    throw new Error('manifest.json must include "id", "name" and "version"');
  }
  const manifest: PluginManifest = {
    key: m.id,
    name: m.name,
    version: m.version,
    icon: typeof m.icon === "string" ? m.icon : undefined,
    description: typeof m.description === "string" ? m.description : undefined,
    order: typeof m.order === "number" ? m.order : 100,
  };
  const format: "koodo" | "kprp" = m.format === "koodo" ? "koodo" : "kprp";
  const script = await scriptFile.async("string");
  // 可选 data.json（插件打包时的持久化数据）
  let data: Record<string, string> | undefined;
  const dataFile = zip.file("data.json");
  if (dataFile) {
    try {
      const raw = await dataFile.async("string");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed as Record<string, string>;
      }
    } catch {
      /* 忽略无效 data */
    }
  }
  return { manifest, script, format, data };
}

/** .kprp 安装链路：解压 → 校验 → 哈希 → 生成落库记录 */
export async function installKprpSource(
  buffer: ArrayBuffer,
  filename = ""
): Promise<PluginRecord> {
  const { manifest, script, format, data } = await parseKprpPackage(buffer);
  validatePluginScript(script);
  return {
    manifest,
    script,
    sha256: hashScript(script),
    installedAt: Date.now(),
    builtin: false,
    format,
    data,
  };
}

/**
 * 执行脚本，取回模块并校验契约。
 * 脚本正文设置 `window.__KOODO_DIVINATION_PLUGIN__ = { manifest, mount }`，
 * 也可以直接 `return { manifest, mount }`。
 */
export function loadPluginModule(record: PluginRecord): PluginModule {
  if (record.format === "kprp") {
    return loadKprpModule(record);
  }
  const g = globalThis as any;
  const previous = g.__KOODO_DIVINATION_PLUGIN__;
  try {
    delete g.__KOODO_DIVINATION_PLUGIN__;
    // eslint-disable-next-line no-new-func
    const factory = new Function(record.script);
    const returned = factory();
    const mod =
      returned && typeof returned === "object" && returned.manifest && returned.mount
        ? returned
        : g.__KOODO_DIVINATION_PLUGIN__;
    if (!mod || typeof mod !== "object") {
      throw new Error("Plugin did not export a module");
    }
    if (typeof mod.manifest?.key !== "string" || typeof mod.mount !== "function") {
      throw new Error('Plugin must export { manifest: { key, ... }, mount(container, api) }');
    }
    return mod as PluginModule;
  } finally {
    g.__KOODO_DIVINATION_PLUGIN__ = previous;
  }
}

// .kprp 的 index.js 是 CommonJS（`const { useState } = React; ... exports.default = X`），
// 执行时注入 React / exports / module，拿组件后包装成统一 mount 契约。
function loadKprpModule(record: PluginRecord): PluginModule {
  const module = { exports: {} as any };
  try {
    // eslint-disable-next-line no-new-func
    const factory = new Function("React", "exports", "module", record.script);
    factory(React, module.exports, module);
  } catch (e) {
    throw new Error("Failed to execute .kprp plugin script: " + (e as Error).message);
  }
  const Component = module.exports.default || module.exports;
  if (typeof Component !== "function") {
    throw new Error('.kprp plugin must export a component via "exports.default"');
  }
  return {
    manifest: record.manifest,
    mount(container, api) {
      const root = api.ReactDOM.createRoot(container);
      root.render(api.React.createElement(Component));
      return () => root.unmount();
    },
  };
}

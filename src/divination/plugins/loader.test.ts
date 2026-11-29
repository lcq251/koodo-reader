import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  hashScript,
  installKprpSource,
  installPluginSource,
  loadPluginModule,
  parseKprpPackage,
  parsePluginSource,
  validatePluginScript,
} from "./loader";
import {
  ensureDemoPlugin,
  getActiveKey,
  installDemoPlugin,
  installPlugin,
  listPlugins,
  removePlugin,
  setActiveKey,
} from "./registry";
import type { PluginRecord } from "./types";

// loadPluginModule 依赖全局 window 承载 window.__KOODO_DIVINATION_PLUGIN__。
// node 环境没有 window，映射到 globalThis。
(globalThis as any).window = globalThis;

const demoSource = readFileSync(
  fileURLToPath(new URL("./demo.plugin.js", import.meta.url)),
  "utf8"
);

const jsPlugin = (manifest: any, body: string) =>
  "// @koodo-plugin " + JSON.stringify(manifest) + "\n" + body;

describe("parsePluginSource", () => {
  it("parses a single-file JS plugin (header manifest + body)", () => {
    const src = jsPlugin(
      { key: "com.x.y", name: "测试", version: "1.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = {};"
    );
    const { manifest, script } = parsePluginSource(src);
    expect(manifest.key).toBe("com.x.y");
    expect(manifest.name).toBe("测试");
    expect(manifest.version).toBe("1.0.0");
    expect(script).toContain("window.__KOODO_DIVINATION_PLUGIN__");
    expect(script).not.toContain("@koodo-plugin");
  });

  it("parses a JSON plugin {manifest, script}", () => {
    const src = JSON.stringify({
      manifest: { key: "com.x.y", name: "测试", version: "2.0.0" },
      script: "window.__KOODO_DIVINATION_PLUGIN__ = {};",
    });
    const { manifest, script } = parsePluginSource(src);
    expect(manifest.key).toBe("com.x.y");
    expect(manifest.version).toBe("2.0.0");
    expect(script).toContain("window.__KOODO_DIVINATION_PLUGIN__");
  });

  it("parses a flat JSON plugin (manifest fields + script)", () => {
    const src = JSON.stringify({
      key: "com.x.y",
      name: "测试",
      version: "3.0.0",
      script: "window.__KOODO_DIVINATION_PLUGIN__ = {};",
    });
    const { manifest, script } = parsePluginSource(src);
    expect(manifest.key).toBe("com.x.y");
    expect(script).toContain("window.__KOODO_DIVINATION_PLUGIN__");
  });

  it("rejects source without the manifest header", () => {
    expect(() => parsePluginSource("window.__KOODO_DIVINATION_PLUGIN__ = {};")).toThrow();
  });

  it("rejects a manifest missing required fields", () => {
    expect(() => parsePluginSource(jsPlugin({ name: "缺 key" }, "var x = 1;"))).toThrow(/key/);
    expect(() => parsePluginSource(jsPlugin({ key: "k", version: "1" }, "var x = 1;"))).toThrow(/name/);
    expect(() => parsePluginSource(jsPlugin({ key: "k", name: "n" }, "var x = 1;"))).toThrow(/version/);
  });
});

describe("validatePluginScript", () => {
  it("accepts valid script", () => {
    expect(() => validatePluginScript("var a = 1;")).not.toThrow();
  });

  it("rejects syntax errors", () => {
    expect(() => validatePluginScript("var = ;")).toThrow(/syntax error/i);
  });
});

describe("hashScript", () => {
  it("produces a stable 64-char hex SHA256", () => {
    const h = hashScript("hello");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashScript("hello")).toBe(h);
  });
});

describe("installPluginSource", () => {
  it("returns a record with sha256 + installedAt + builtin=false", () => {
    const src = jsPlugin(
      { key: "com.x.y", name: "测试", version: "1.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = {};"
    );
    const record = installPluginSource(src, "a.plugin.js");
    expect(record.manifest.key).toBe("com.x.y");
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(record.installedAt).toBeGreaterThan(0);
    expect(record.builtin).toBe(false);
  });
});

describe("loadPluginModule", () => {
  it("returns the exported module", () => {
    const src = jsPlugin(
      { key: "com.x.y", name: "测试", version: "1.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = { manifest: { key: 'com.x.y', name: '测试', version: '1.0.0' }, mount() {} };"
    );
    const record = installPluginSource(src);
    const mod = loadPluginModule(record);
    expect(mod.manifest.key).toBe("com.x.y");
    expect(typeof mod.mount).toBe("function");
  });

  it("rejects a script that does not export a module", () => {
    const src = jsPlugin({ key: "com.x.y", name: "测试", version: "1.0.0" }, "var x = 1;");
    const record = installPluginSource(src);
    expect(() => loadPluginModule(record)).toThrow(/did not export a module/);
  });

  it("rejects a module missing mount", () => {
    const src = jsPlugin(
      { key: "com.x.y", name: "测试", version: "1.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = { manifest: { key: 'com.x.y', name: '测试', version: '1.0.0' } };"
    );
    const record = installPluginSource(src);
    expect(() => loadPluginModule(record)).toThrow(/mount/);
  });

  it("mounts the demo plugin and returns a cleanup that unmounts", () => {
    const record = installPluginSource(demoSource, "demo.plugin.js");
    expect(record.manifest.key).toBe("demo.divination");

    const unmount = vi.fn();
    const render = vi.fn();
    const fakeReactDOM = { createRoot: () => ({ render, unmount }) };

    // 真 react 的 createElement 足够，demo 的 App 不会被渲染
    const api = {
      React,
      ReactDOM: fakeReactDOM,
      manifest: record.manifest,
      books: { list: () => Promise.resolve([]) },
      store: { subscribe: () => () => {} },
      config: { setJSON: () => {}, getJSON: () => null },
    };

    const mod = loadPluginModule(record);
    const container = {} as HTMLElement;
    const cleanup = mod.mount(container, api as any);
    expect(render).toHaveBeenCalledTimes(1);

    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(unmount).toHaveBeenCalledTimes(1);
  });
});

describe("registry", () => {
  beforeEach(() => {
    // 用内存存储保证测试隔离
    listPlugins().forEach((p: PluginRecord) => removePlugin(p.manifest.key));
  });

  it("installs, updates and removes plugins by key", () => {
    const src1 = jsPlugin(
      { key: "com.x.y", name: "插件A", version: "1.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = {};"
    );
    installPlugin(installPluginSource(src1));
    expect(listPlugins().length).toBe(1);

    // 同 key 更新
    const src2 = jsPlugin(
      { key: "com.x.y", name: "插件A", version: "2.0.0" },
      "window.__KOODO_DIVINATION_PLUGIN__ = {};"
    );
    installPlugin(installPluginSource(src2));
    expect(listPlugins().length).toBe(1);
    expect(listPlugins()[0].manifest.version).toBe("2.0.0");

    removePlugin("com.x.y");
    expect(listPlugins().length).toBe(0);
  });

  it("seeds the demo plugin only once, and reinstall forces it", () => {
    expect(ensureDemoPlugin(demoSource)).toBe(true);
    expect(listPlugins().some((p) => p.manifest.key === "demo.divination")).toBe(true);

    // 已播种，再次调用不重复安装
    expect(ensureDemoPlugin(demoSource)).toBe(false);
    expect(listPlugins().filter((p) => p.manifest.key === "demo.divination").length).toBe(1);

    // 删除后不复活
    removePlugin("demo.divination");
    expect(ensureDemoPlugin(demoSource)).toBe(false);
    expect(listPlugins().length).toBe(0);

    // 显式重装
    expect(installDemoPlugin(demoSource)).toBe(true);
    expect(listPlugins().some((p) => p.manifest.key === "demo.divination")).toBe(true);
  });

  it("tracks the active plugin key", () => {
    expect(getActiveKey()).toBe(null);
    setActiveKey("demo.divination");
    expect(getActiveKey()).toBe("demo.divination");
  });
});

describe("kprp package", () => {
  const makeKprp = async (manifest: any, indexJs: string): Promise<ArrayBuffer> => {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify(manifest));
    zip.file("index.js", indexJs);
    return zip.generateAsync({ type: "arraybuffer" });
  };

  const todoManifest = {
    id: "todo-plugin",
    name: "待办事项",
    version: "1.0.0",
    description: "测试",
    icon: "✅",
  };

  const todoIndex = [
    "const { useState } = React;",
    "function TodoPanel() { return React.createElement('div', null, 'todo'); }",
    "exports.default = TodoPanel;",
  ].join("\n");

  it("parses a .kprp package (id -> key)", async () => {
    const buf = await makeKprp(todoManifest, todoIndex);
    const { manifest, script } = await parseKprpPackage(buf);
    expect(manifest.key).toBe("todo-plugin");
    expect(manifest.name).toBe("待办事项");
    expect(manifest.version).toBe("1.0.0");
    expect(manifest.icon).toBe("✅");
    expect(script).toContain("TodoPanel");
  });

  it("installs a .kprp package into a record with format=kprp", async () => {
    const buf = await makeKprp(todoManifest, todoIndex);
    const record = await installKprpSource(buf, "x.kprp");
    expect(record.format).toBe("kprp");
    expect(record.manifest.key).toBe("todo-plugin");
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a .kprp missing manifest.json", async () => {
    const zip = new JSZip();
    zip.file("index.js", todoIndex);
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    await expect(parseKprpPackage(buf)).rejects.toThrow(/manifest.json/);
  });

  it("mounts a .kprp plugin (renders the exported component)", async () => {
    const buf = await makeKprp(todoManifest, todoIndex);
    const record = await installKprpSource(buf, "x.kprp");

    const unmount = vi.fn();
    const render = vi.fn();
    const fakeReactDOM = { createRoot: () => ({ render, unmount }) };
    const api = {
      React,
      ReactDOM: fakeReactDOM,
      manifest: record.manifest,
    };

    const mod = loadPluginModule(record);
    const cleanup = mod.mount({} as HTMLElement, api as any);
    expect(render).toHaveBeenCalledTimes(1);
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(unmount).toHaveBeenCalledTimes(1);
  });

  it("rejects a .kprp whose index.js does not export a component", async () => {
    const buf = await makeKprp(todoManifest, "var x = 1;");
    const record = await installKprpSource(buf, "x.kprp");
    expect(() => loadPluginModule(record)).toThrow(/exports.default/);
  });
});

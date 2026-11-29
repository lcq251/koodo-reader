import type { PluginRecord } from "./types";
import { installPluginSource } from "./loader";

const STORAGE_KEY = "divinationPlugins";
const ACTIVE_KEY = "divinationActivePlugin";
const SEEDED_KEY = "divinationDemoSeeded";

// localStorage 在 Node 22+ 存在但不可用（--localstorage-file 未提供），
// 必须真探测而非只判存在。
let cached: Storage | null = null;

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size;
    },
  };
}

const getStorage = (): Storage => {
  if (cached) return cached;
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      localStorage.getItem(STORAGE_KEY); // 真探测
      return (cached = localStorage);
    }
  } catch {
    /* node 环境 localStorage 不可用 */
  }
  return (cached = createMemoryStorage());
};

// 订阅：插件列表 / activeKey 变化时通知（sidebar、宿主页等 UI 订阅刷新）
const listeners = new Set<() => void>();
export function subscribeRegistry(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function notifyRegistry() {
  listeners.forEach((fn) => fn());
}

/** 已安装插件列表 */
export function listPlugins(): PluginRecord[] {
  try {
    const raw = getStorage().getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as PluginRecord[]) : [];
  } catch {
    return [];
  }
}

function persist(list: PluginRecord[]): void {
  getStorage().setItem(STORAGE_KEY, JSON.stringify(list));
}

export function getPlugin(key: string): PluginRecord | null {
  return listPlugins().find((p) => p.manifest.key === key) ?? null;
}

/** 安装 / 更新（同 key 视为更新），若 record 带 data 则恢复插件私有数据 */
export function installPlugin(record: PluginRecord): void {
  const list = listPlugins();
  const idx = list.findIndex((p) => p.manifest.key === record.manifest.key);
  if (idx >= 0) {
    list[idx] = record;
  } else {
    list.push(record);
  }
  persist(list);
  if (record.data) {
    restorePluginData(record.manifest.key, record.data);
  }
  notifyRegistry();
}

/** 收集插件私有存储数据（koodo.plugin.<key>. 前缀），无数据返回 null */
export function collectPluginData(key: string): Record<string, string> | null {
  const prefix = `koodo.plugin.${key}.`;
  const storage = getStorage();
  const data: Record<string, string> = {};
  let found = false;
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(prefix)) {
      data[k.slice(prefix.length)] = storage.getItem(k) ?? "";
      found = true;
    }
  }
  return found ? data : null;
}

function restorePluginData(key: string, data: Record<string, string>): void {
  const prefix = `koodo.plugin.${key}.`;
  const storage = getStorage();
  for (const [k, v] of Object.entries(data)) {
    storage.setItem(prefix + k, v);
  }
}

export function removePlugin(key: string): void {
  persist(listPlugins().filter((p) => p.manifest.key !== key));
  notifyRegistry();
}

export function getActiveKey(): string | null {
  return getStorage().getItem(ACTIVE_KEY);
}

export function setActiveKey(key: string): void {
  getStorage().setItem(ACTIVE_KEY, key);
  notifyRegistry();
}

export function isDemoSeeded(): boolean {
  return getStorage().getItem(SEEDED_KEY) === "yes";
}

/** 播种示例插件（只一次，删除后不复活）；返回是否真的安装了 */
export function ensureDemoPlugin(source: string): boolean {
  if (isDemoSeeded()) return false;
  getStorage().setItem(SEEDED_KEY, "yes");
  return installDemoPlugin(source);
}

/** 强制安装 / 重装示例插件（标记为固定内置插件） */
export function installDemoPlugin(source: string): boolean {
  const record = installPluginSource(source, "demo.plugin.js");
  record.builtin = true;
  installPlugin(record);
  return true;
}

/** 固定插件（builtin）播种：不存在则安装，存在则不重复 */
export function ensureBuiltinPlugin(source: string): boolean {
  const record = installPluginSource(source, "builtin.plugin.js");
  if (listPlugins().some((p) => p.manifest.key === record.manifest.key)) {
    return false;
  }
  record.builtin = true;
  installPlugin(record);
  return true;
}

/** 强制重装固定插件（builtin） */
export function installBuiltinPlugin(source: string): boolean {
  const record = installPluginSource(source, "builtin.plugin.js");
  record.builtin = true;
  installPlugin(record);
  return true;
}

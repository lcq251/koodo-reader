// 占卜测算插件契约类型定义。

/** 插件清单（首行 `// @koodo-plugin {...}` 注释里的字段） */
export interface PluginManifest {
  /** 插件唯一标识，形如 com.example.name */
  key: string;
  /** 显示名称 */
  name: string;
  /** 版本号 */
  version: string;
  /** 图标（emoji 或单字符），可选 */
  icon?: string;
  /** 二级菜单排序，越小越靠前，默认 100 */
  order?: number;
  /** 描述，可选 */
  description?: string;
}

/** 安装后落库的记录（含脚本源码与完整性哈希） */
export interface PluginRecord {
  manifest: PluginManifest;
  /** 原始脚本正文（单文件 JS 去掉首行清单注释后的部分；.kprp 为 index.js 原文） */
  script: string;
  /** 脚本 SHA256，用于完整性校验 */
  sha256: string;
  /** 安装时间戳（毫秒） */
  installedAt: number;
  /** 是否内置插件 */
  builtin?: boolean;
  /** 脚本格式：koodo=单文件 JS/JSON 契约（默认），kprp=zip 打包（exports.default 组件） */
  format?: "koodo" | "kprp";
  /** 插件打包时的持久化数据（storage 前缀下的键值），上传时恢复 */
  data?: Record<string, string>;
}

/** mount 返回的清理函数（可选） */
export type PluginCleanup = void | (() => void);

/** 插件模块导出契约 */
export interface PluginModule {
  manifest: PluginManifest;
  mount: (container: HTMLElement, api: DivinationPluginApi) => PluginCleanup;
  unmount?: (container: HTMLElement, api: DivinationPluginApi) => void;
}

/** 插件私有前缀存储（localStorage，带 koodo.plugin.<key>. 前缀） */
export interface PluginStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
}

/** 对插件完全开放的数据权限 */
export interface DivinationPluginApi {
  manifest: PluginManifest;
  database: {
    getAllRecords: (dbName: string) => Promise<any[]>;
    getRecord: (key: string, dbName: string) => Promise<any | null>;
    saveRecord: (record: any, dbName: string) => Promise<any>;
    updateRecord: (record: any, dbName: string) => Promise<any>;
    deleteRecord: (key: string, dbName: string) => Promise<any>;
  };
  config: {
    get: (key: string) => string;
    set: (key: string, value: string) => void;
    getJSON: <T = any>(key: string, def?: T) => T;
    setJSON: (key: string, value: any) => void;
    getMap: (key: string, name: string) => any;
    setMap: (key: string, value: any, name: string) => void;
    getAllMap: (name: string) => Record<string, any>;
    getList: (name: string) => any[];
    setList: (key: string, name: string) => void;
  };
  store: {
    getState: () => any;
    subscribe: (listener: (state: any, prevState: any) => void) => () => void;
    zustand: any;
  };
  books: {
    list: () => Promise<any[]>;
    count: () => Promise<number>;
    get: (key: string) => Promise<any | null>;
  };
  notes: {
    list: () => Promise<any[]>;
    count: () => Promise<number>;
  };
  electron: any;
  React: any;
  ReactDOM: any;
  toast: any;
  t: (key: string) => string;
  log: (...args: any[]) => void;
  container: HTMLElement;
  storage: PluginStorage;
}

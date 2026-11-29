# 占卜测算插件开发文档

「占卜测算」是侧边栏第一项一级菜单。点开后进入插件宿主页：

- **左侧** = 二级菜单（`order` 升序） + 底部的管理按钮（上传 / 下载示例 / 重装示例）
- **右侧** = 插件界面（当前选中插件渲染在这里）

二级菜单的每一项都对应一个**已安装插件**，插件通过**上传本地文件**安装，运行时对主程序数据**完全开放**。

## 1. 快速开始

1. 在宿主页点「下载示例插件」，拿到 `demo.plugin.js`。
2. 改它的 `manifest`（key / name / version / icon / order）和 `mount` 里的界面。
3. 点「上传插件」选择改好的文件，即安装（同 `key` 视为更新）。
4. 刷新页面后插件从 `localStorage.divinationPlugins` 恢复，并自动选中上次的插件。

> 示例插件只播种一次，删除后不复活；「重装示例插件」可强制装回。

## 2. 插件文件格式

### 2.1 单文件 JS（推荐）

首行是 `@koodo-plugin` 清单注释，正文设置 `window.__KOODO_DIVINATION_PLUGIN__`：

```js
// @koodo-plugin {"key":"com.example.liuyao","name":"六爻起卦","version":"1.0.0","icon":"🎴","order":20}
window.__KOODO_DIVINATION_PLUGIN__ = {
  manifest: { key: "com.example.liuyao", name: "六爻起卦", version: "1.0.0" },
  mount(container, api) {
    container.textContent = "hello " + api.manifest.name;
    return () => { container.textContent = ""; };
  },
};
```

- 安装时**只读清单注释、不执行代码**（避免「选中文件即执行」）。
- 脚本内**禁止 `import`**（`new Function` 里无法解析），依赖全部由 `api` 注入。

### 2.2 JSON

```json
{
  "manifest": { "key": "...", "name": "...", "version": "..." },
  "script": "window.__KOODO_DIVINATION_PLUGIN__ = { ... }"
}
```

也兼容清单字段与 `script` 平铺的写法。

## 3. manifest 字段

| 字段 | 必填 | 类型 | 说明 |
| --- | --- | --- | --- |
| `key` | ✅ | string | 插件唯一标识，形如 `com.example.name` |
| `name` | ✅ | string | 二级菜单显示名 |
| `version` | ✅ | string | 版本号 |
| `icon` | ❌ | string | 图标（emoji 或单字符），默认 📦 |
| `order` | ❌ | number | 二级菜单排序，越小越靠前，默认 100 |
| `description` | ❌ | string | 描述 |

## 4. mount 契约与生命周期

```ts
mount(container: HTMLElement, api: DivinationPluginApi): void | (() => void)
```

- `mount` 把界面渲染进 `container`（宿主为每个插件新建独占节点）。
- 返回的函数是**清理函数**，在切走 / 删除插件 / 离开页面时调用（常用于 `root.unmount()`）。
- 宿主卸载插件采用延迟到微任务再执行清理（规避 React 19 同步 unmount 崩溃）。

## 5. api 参考（对插件完全开放）

| 字段 | 内容 |
| --- | --- |
| `api.manifest` | 插件自身清单（`key`/`name`/`version`/`icon`/`order`） |
| `api.database` | 主程序任意表：`getAllRecords(dbName)` / `getRecord(key, dbName)` / `saveRecord(record, dbName)` / `updateRecord(record, dbName)` / `deleteRecord(key, dbName)` |
| `api.config` | 读写主程序 `readerConfig`：`get(key)` / `set(key, value)` / `getJSON(key, def?)` / `setJSON(key, value)` / `getMap(key, name)` / `setMap(key, value, name)` / `getAllMap(name)` / `getList(name)` / `setList(key, name)` |
| `api.store` | Zustand store：`getState()` / `subscribe(listener)` / `zustand`（可直接 `getState().handleXxx()` 派发 action） |
| `api.books` | 书库便捷方法：`list()` / `count()` / `get(key)` |
| `api.notes` | 笔记便捷方法：`list()` / `count()` |
| `api.electron` | `window.electronAPI`（web 模式为 `undefined`） |
| `api.React` / `api.ReactDOM` | 直接写 React 组件，无需打包（`api.ReactDOM.createRoot(container)`） |
| `api.toast` | react-hot-toast |
| `api.t` | i18n 翻译函数 |
| `api.log` | 带插件前缀的 `console.log` |
| `api.container` | 当前挂载节点 |
| `api.storage` | 插件私有 localStorage，自动加 `koodo.plugin.<key>.` 前缀：`getItem` / `setItem` / `removeItem` / `clear` |

## 6. 完整示例（React 组件 + 全开放数据）

```js
// @koodo-plugin {"key":"demo.divination","name":"占卜演示","version":"1.0.0","icon":"🔮","order":10}
window.__KOODO_DIVINATION_PLUGIN__ = {
  manifest: { key: "demo.divination", name: "占卜演示", version: "1.0.0", icon: "🔮", order: 10 },

  mount(container, api) {
    const { React, ReactDOM } = api;
    const { useState, useEffect } = React;
    const h = React.createElement;

    function App() {
      const [books, setBooks] = useState(null);

      useEffect(() => {
        api.books.list().then(setBooks).catch(() => setBooks([]));
        return api.store.subscribe((state) => {
          // 实时拿到 sidebar.mode 等主程序状态
        });
      }, []);

      return h("div", null,
        h("h2", null, api.manifest.icon + " " + api.manifest.name),
        books === null
          ? h("p", null, "加载中…")
          : h("ul", null, books.map((b) => h("li", { key: b.key }, b.name)))
      );
    }

    const root = ReactDOM.createRoot(container);
    root.render(h(App));
    return () => root.unmount();
  },
};
```

## 7. 安装 / 存储

- 上传 `.js` / `.json` → 解析清单 → `new Function` 语法检查（不执行）→ SHA256 → 写入 `localStorage.divinationPlugins`；同 `key` 视为更新。
- 存储键：`divinationPlugins`（已安装插件记录）、`divinationActivePlugin`（上次选中）、`divinationDemoSeeded`（示例是否已播种）。

## 8. 开发提示与限制

- 插件脚本等价于主程序代码（`new Function` + 全开放 API），仅限本地自用；接入插件市场前需域名白名单或签名校验。
- 插件只存 localStorage，未进 `plugins` 表 / 云同步，换设备需重新上传。
- 二级菜单在页面左侧；如需改回右侧，改 `divination-plugins.css` 的 grid 列顺序即可。

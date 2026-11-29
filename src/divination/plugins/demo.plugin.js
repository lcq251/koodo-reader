// @koodo-plugin {"key":"demo.divination","name":"占卜演示","version":"1.0.0","icon":"🔮","order":10}

// 可上传插件的最小示例：展示宿主对插件完全开放的数据权限。
// 脚本内禁止 import，依赖全部由 mount(container, api) 注入的 api 提供。
// 首行 @koodo-plugin 清单在安装时只读、不执行代码。
window.__KOODO_DIVINATION_PLUGIN__ = {
  manifest: {
    key: "demo.divination",
    name: "占卜演示",
    version: "1.0.0",
    icon: "🔮",
    order: 10,
  },

  mount(container, api) {
    const { React, ReactDOM } = api;
    const { useState, useEffect, useCallback } = React;
    const h = React.createElement;

    function DemoApp() {
      const [books, setBooks] = useState(null);
      const [sidebarMode, setSidebarMode] = useState("");
      const [configValue, setConfigValue] = useState(null);
      const [wroteConfig, setWroteConfig] = useState(false);

      useEffect(() => {
        let alive = true;
        api.books
          .list()
          .then((list) => {
            if (alive) setBooks(list || []);
          })
          .catch(() => {
            if (alive) setBooks([]);
          });
        const unsub = api.store.subscribe((state) => {
          if (alive) setSidebarMode(state.sidebar && state.sidebar.mode);
        });
        return () => {
          alive = false;
          unsub();
        };
      }, []);

      const writeConfig = useCallback(() => {
        const value = { writtenAt: Date.now(), note: "demo 插件写入的配置" };
        api.config.setJSON("divinationDemoConfig", value);
        setConfigValue(api.config.getJSON("divinationDemoConfig"));
        setWroteConfig(true);
      }, []);

      return h(
        "div",
        { className: "demo-divination-app" },
        h("h2", { className: "demo-title" }, (api.manifest.icon || "") + " " + api.manifest.name),
        h(
          "p",
          { className: "demo-meta" },
          "key: " + api.manifest.key + " · v" + api.manifest.version + " · 这是一个可上传插件的演示"
        ),
        h(
          "div",
          { className: "demo-section" },
          h("h3", null, "书库（api.books.list）"),
          books === null
            ? h("p", { className: "demo-hint" }, "加载中…")
            : books.length === 0
              ? h("p", { className: "demo-hint" }, "暂无图书")
              : h(
                  "ul",
                  { className: "demo-book-list" },
                  books.slice(0, 8).map((b) => h("li", { key: b.key || b.name }, b.name))
                )
        ),
        h(
          "div",
          { className: "demo-section" },
          h("h3", null, "实时状态（api.store.subscribe）"),
          h("p", { className: "demo-hint" }, "当前 sidebar.mode = " + (sidebarMode || "（未就绪）"))
        ),
        h(
          "div",
          { className: "demo-section" },
          h("h3", null, "配置读写（api.config）"),
          h("button", { className: "demo-button", onClick: writeConfig }, "写入 readerConfig"),
          wroteConfig && h("p", { className: "demo-hint" }, "已写入，读回：" + JSON.stringify(configValue))
        )
      );
    }

    const root = ReactDOM.createRoot(container);
    root.render(h(DemoApp));
    return () => root.unmount();
  },
};

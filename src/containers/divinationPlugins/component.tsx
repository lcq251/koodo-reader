import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { saveAs } from "file-saver";
import JSZip from "jszip";
import "./divination-plugins.css";
import yijingSource from "../../divination/plugins/yijing.plugin.js?raw";
import {
  installKprpSource,
  installPluginSource,
  loadPluginModule,
} from "../../divination/plugins/loader";
import {
  collectPluginData,
  ensureBuiltinPlugin,
  getActiveKey,
  installBuiltinPlugin,
  installPlugin,
  listPlugins,
  removePlugin,
  setActiveKey,
} from "../../divination/plugins/registry";
import { buildPluginApi } from "../../divination/plugins/api";
import { useAppStore } from "../../store/useAppStore";
import type { PluginRecord } from "../../divination/plugins/types";

const DivinationPluginsPage = () => {
  const { t } = useTranslation();
  // t 身份会随语言切换变化，走 ref 避免 mount effect 因 t 重跑
  const translateRef = useRef(t);
  translateRef.current = t;
  const isCollapsed = useAppStore((s) => s.sidebar.isCollapsed);
  const location = useLocation();
  // 插件管理页显示管理按钮，占卜测算页只显示插件内容
  const manageMode = location.pathname.includes("pluginManager");

  const [plugins, setPlugins] = useState<PluginRecord[]>(() => {
    ensureBuiltinPlugin(yijingSource); // 固定插件（学易之道）播种，不存在才安装
    return listPlugins();
  });
  const [activeKey, setActiveKeyState] = useState<string>(() => {
    const list = listPlugins();
    const saved = getActiveKey();
    if (saved && list.some((p) => p.manifest.key === saved)) return saved;
    const builtin = list.find((p) => p.builtin);
    return (builtin ?? list[0])?.manifest.key ?? "";
  });
  const [viewVersion, setViewVersion] = useState(0);
  const [error, setError] = useState("");
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeEntry = useMemo(() => {
    return plugins.find((p) => p.manifest.key === activeKey) ?? plugins[0] ?? null;
  }, [plugins, activeKey]);

  // 首次加载把默认 activeKey 写回 localStorage，让 sidebar 下拉高亮同步
  useEffect(() => {
    if (activeKey && !getActiveKey()) {
      setActiveKey(activeKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 挂载活跃插件到独立根节点，cleanup 延迟到微任务（React 19 同步 unmount 会崩）
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (!activeEntry) {
      setError(t("No plugins installed"));
      return;
    }
    setError("");

    const host = document.createElement("div");
    host.className = "divination-plugin-root";
    viewport.appendChild(host);

    let cleanupFn: (() => void) | void;
    try {
      const mod = loadPluginModule(activeEntry);
      const api = buildPluginApi(host, activeEntry.manifest, translateRef.current);
      cleanupFn = mod.mount(host, api);
    } catch (e) {
      console.error("Plugin load failed:", e);
      setError(t("Plugin load failed"));
      host.remove();
      return;
    }

    return () => {
      const runCleanup = () => {
        try {
          if (cleanupFn) cleanupFn();
        } catch (e) {
          console.error("Plugin cleanup failed:", e);
        }
      };
      queueMicrotask(runCleanup);
      host.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEntry, viewVersion]);

  const refreshPlugins = useCallback(() => {
    setPlugins(listPlugins());
  }, []);

  const selectPlugin = useCallback((key: string) => {
    setActiveKeyState(key);
    setActiveKey(key);
  }, []);

  const handleUpload = useCallback(
    async (file: File) => {
      try {
        let record;
        if (file.name.toLowerCase().endsWith(".kprp")) {
          const buffer = await file.arrayBuffer();
          record = await installKprpSource(buffer, file.name);
        } else {
          const text = await file.text();
          record = installPluginSource(text, file.name);
        }
        const existed = listPlugins().some(
          (p) => p.manifest.key === record.manifest.key
        );
        installPlugin(record);
        refreshPlugins();
        setActiveKeyState(record.manifest.key);
        setActiveKey(record.manifest.key);
        setViewVersion((v) => v + 1);
        toast.success(t(existed ? "Plugin updated" : "Plugin installed"));
      } catch (e) {
        toast.error(t("Plugin load failed") + ": " + (e as Error).message);
      }
    },
    [refreshPlugins, t]
  );

  const handleRemove = useCallback(
    (key: string) => {
      if (!window.confirm(t("Remove plugin") + "?")) return;
      removePlugin(key);
      const list = listPlugins();
      refreshPlugins();
      setActiveKeyState((cur) => {
        if (cur !== key) return cur;
        const next = list[0]?.manifest.key ?? "";
        if (next) setActiveKey(next);
        return next;
      });
      setViewVersion((v) => v + 1);
      toast.success(t("Plugin removed"));
    },
    [refreshPlugins, t]
  );

  const handleDownloadDemo = useCallback(() => {
    // Electron 渲染进程里手动 a.click() 下载 blob 会被 Chromium 拦截，须用 file-saver
    const blob = new Blob([yijingSource], {
      type: "text/javascript;charset=utf-8",
    });
    saveAs(blob, "yijing.plugin.js");
  }, []);

  const handleDownloadPlugin = useCallback(
    async (record: PluginRecord) => {
      try {
        // 统一打包 zip：manifest.json（配置）+ index.js（代码）+ data.json（数据，可选）
        const manifest = {
          id: record.manifest.key,
          name: record.manifest.name,
          version: record.manifest.version,
          description: record.manifest.description,
          icon: record.manifest.icon,
          format: record.format || "koodo",
        };
        const zip = new JSZip();
        zip.file("manifest.json", JSON.stringify(manifest, null, 2));
        zip.file("index.js", record.script);
        const data = collectPluginData(record.manifest.key);
        if (data) {
          zip.file("data.json", JSON.stringify(data, null, 2));
        }
        const blob = await zip.generateAsync({ type: "blob" });
        saveAs(blob, `${record.manifest.key}.kprp`);
      } catch (e) {
        toast.error(t("Plugin load failed") + ": " + (e as Error).message);
      }
    },
    [t]
  );

  const handleReinstallDemo = useCallback(() => {
    installBuiltinPlugin(yijingSource);
    refreshPlugins();
    setActiveKeyState("yijing.study");
    setActiveKey("yijing.study");
    setViewVersion((v) => v + 1);
    toast.success(t("Plugin installed"));
  }, [refreshPlugins, t]);

  const sortedPlugins = useMemo(() => {
    return [...plugins].sort(
      (a, b) =>
        (a.manifest.order ?? 100) - (b.manifest.order ?? 100) ||
        a.manifest.name.localeCompare(b.manifest.name)
    );
  }, [plugins]);

  return (
    <div
      className="divination-plugin-page"
      style={isCollapsed ? { left: "70px", width: "calc(100vw - 70px)" } : {}}
    >
      <div className="divination-plugin-viewport" ref={viewportRef}>
        {error && <div className="divination-plugin-error">{error}</div>}
      </div>
      <div className="divination-plugin-rail">
        <div className="rail-header">{t("Second-level menu")}</div>
        <ul className="rail-list">
          {sortedPlugins.map((p) => (
            <li
              key={p.manifest.key}
              className={
                "rail-item" +
                (p.manifest.key === activeEntry?.manifest.key ? " active" : "")
              }
              onClick={() => selectPlugin(p.manifest.key)}
            >
              <span className="rail-icon">
                {p.manifest.icon && /^https?:\/\//.test(p.manifest.icon) ? (
                  <img
                    src={p.manifest.icon}
                    alt=""
                    style={{
                      width: 16,
                      height: 16,
                      objectFit: "contain",
                      display: "block",
                    }}
                  />
                ) : (
                  p.manifest.icon || "📦"
                )}
              </span>
              <span className="rail-name">{p.manifest.name}</span>
              {manageMode && (
                <span
                  className="rail-download"
                  title={t("Download")}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownloadPlugin(p);
                  }}
                >
                  ⬇
                </span>
              )}
              {manageMode && !p.builtin && (
                <span
                  className="rail-remove"
                  title={t("Remove plugin")}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(p.manifest.key);
                  }}
                >
                  ×
                </span>
              )}
            </li>
          ))}
        </ul>
        {plugins.length === 0 && (
          <div className="rail-empty">{t("No plugins installed")}</div>
        )}
        {manageMode && (
          <div className="rail-actions">
            <button
              className="rail-button"
              onClick={() => fileInputRef.current?.click()}
            >
              {t("Upload Plugin")}
            </button>
            <button className="rail-button" onClick={handleDownloadDemo}>
              {t("Download Home Plugin")}
            </button>
            <button className="rail-button" onClick={handleReinstallDemo}>
              {t("Reinstall Home Plugin")}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".js,.json,.kprp"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUpload(file);
                e.target.value = "";
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default DivinationPluginsPage;

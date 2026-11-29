import React from "react";
import * as ReactDOMClient from "react-dom/client";
import toast from "react-hot-toast";
import DatabaseService from "../../utils/storage/databaseService";
import { ConfigService } from "../../assets/lib/kookit-extra-browser.min";
import { useAppStore } from "../../store/useAppStore";
import type { DivinationPluginApi, PluginManifest, PluginStorage } from "./types";

/**
 * 组装对插件完全开放的数据权限。依赖全部由 api 注入，插件脚本内无需 import。
 */
export function buildPluginApi(
  container: HTMLElement,
  manifest: PluginManifest,
  t: (key: string) => string
): DivinationPluginApi {
  const pluginKey = manifest.key;
  const prefix = `koodo.plugin.${pluginKey}.`;

  const storage: PluginStorage = {
    getItem: (key) => localStorage.getItem(prefix + key),
    setItem: (key, value) => localStorage.setItem(prefix + key, value),
    removeItem: (key) => localStorage.removeItem(prefix + key),
    clear: () => {
      // 仅清除本插件前缀下的键
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);
      }
      keys.forEach((k) => localStorage.removeItem(k));
    },
  };

  return {
    manifest,
    database: {
      getAllRecords: (dbName) => DatabaseService.getAllRecords(dbName),
      getRecord: (key, dbName) => DatabaseService.getRecord(key, dbName),
      saveRecord: (record, dbName) => DatabaseService.saveRecord(record, dbName),
      updateRecord: (record, dbName) => DatabaseService.updateRecord(record, dbName),
      deleteRecord: (key, dbName) => DatabaseService.deleteRecord(key, dbName),
    },
    config: {
      get: (key) => ConfigService.getReaderConfig(key),
      set: (key, value) => ConfigService.setReaderConfig(key, value),
      getJSON: (key, def) => {
        try {
          const raw = ConfigService.getReaderConfig(key);
          return raw ? JSON.parse(raw) : def;
        } catch {
          return def;
        }
      },
      setJSON: (key, value) => ConfigService.setReaderConfig(key, JSON.stringify(value)),
      getMap: (key, name) => ConfigService.getMapConfig(key, name),
      setMap: (key, value, name) => ConfigService.setMapConfig(key, value, name),
      getAllMap: (name) => ConfigService.getAllMapConfig(name),
      getList: (name) => ConfigService.getAllListConfig(name),
      setList: (key, name) => ConfigService.setListConfig(key, name),
    },
    store: {
      getState: () => useAppStore.getState(),
      subscribe: (listener) => useAppStore.subscribe(listener),
      zustand: useAppStore,
    },
    books: {
      list: () => DatabaseService.getAllRecords("books"),
      count: async () => (await DatabaseService.getAllRecords("books")).length,
      get: (key) => DatabaseService.getRecord(key, "books"),
    },
    notes: {
      list: () => DatabaseService.getAllRecords("notes"),
      count: async () => (await DatabaseService.getAllRecords("notes")).length,
    },
    electron: (window as any).electronAPI,
    React,
    ReactDOM: ReactDOMClient,
    toast,
    t,
    log: (...args) => console.log(`[divination-plugin:${pluginKey}]`, ...args),
    container,
    storage,
  };
}

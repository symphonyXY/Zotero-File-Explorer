// 合并过期查询，所有回执与设置统一流转。
import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaults,
  emptySearch,
  type Settings,
  type Meta,
  type Paper,
  type Search,
  type Feedback,
} from "../../shared/models";
import { tr } from "../i18n";
import { useDebounced } from "../components/controls";
export function useWorkspace() {
  const [settings, setSettings] = useState<Settings>(structuredClone(defaults)),
    [meta, setMeta] = useState<Meta>({
      instance: "",
      libraries: [],
      collections: [],
      count: 0,
      lastSync: "",
      warning: "",
    }),
    [rows, setRows] = useState<Paper[]>([]),
    [total, setTotal] = useState(0),
    [filters, setFilters] = useState<Search>({ ...emptySearch, limit: 20000 }),
    [feedback, setFeedback] = useState<Feedback>({ kind: "idle", message: "" }),
    [system, setSystem] = useState({
      dark: false,
      transparent: true,
      animated: true,
      material: false,
    }),
    [epoch, setEpoch] = useState(0),
    [loaded, setLoaded] = useState(false),
    [searching, setSearching] = useState(false);
  const latest = useRef(0),
    reset = useRef<ReturnType<typeof setTimeout>>(undefined),
    debounced = useDebounced(filters, 120);
  const notify = useCallback((f: Feedback) => {
    clearTimeout(reset.current);
    setFeedback(f);
    if (f.kind === "success")
      reset.current = setTimeout(
        () => setFeedback({ kind: "idle", message: "" }),
        2500,
      );
  }, []);
  const fail = useCallback(
    (e: any, retry?: Feedback["retry"]) =>
      notify({ kind: "error", message: e.message || "api_error", retry }),
    [notify],
  );
  useEffect(() => {
    void window.zfe
      .call("boot")
      .then((data) => {
        setSettings(data.settings);
        setFilters((f) => ({
          ...f,
          sort: data.settings.sort,
          descending: data.settings.descending,
        }));
        setMeta(data.meta);
        setSystem(data.system);
        setLoaded(true);
        if (data.meta.warning)
          notify({ kind: "error", message: data.meta.warning });
      })
      .catch(fail);
    const off = window.zfe.onEvent((e) => {
      if (e.type === "feedback") notify(e.data);
      if (e.type === "changed") {
        setMeta(e.data);
        setEpoch((v) => v + 1);
      }
      if (e.type === "settings") setSettings(e.data);
      if (e.type === "system") setSystem(e.data);
      if (e.type === "visibility")
        document.documentElement.dataset.paused = String(!e.data);
    });
    return () => {
      off();
      clearTimeout(reset.current);
    };
  }, [fail, notify]);
  useEffect(() => {
    if (!loaded) return;
    const generation = ++latest.current;
    setSearching(true);
    void window.zfe
      .call<{ rows: Paper[]; total: number }>("search", debounced)
      .then((r) => {
        if (generation === latest.current) {
          setRows(r.rows);
          setTotal(r.total);
        }
      })
      .catch((e) => {
        if (generation === latest.current) fail(e, "search");
      })
      .finally(() => {
        if (generation === latest.current) setSearching(false);
      });
    return () => {
      latest.current++;
    };
  }, [loaded, debounced, epoch, fail]);
  useEffect(() => {
    const root = document.documentElement,
      dark =
        settings.theme === "system" ? system.dark : settings.theme !== "light";
    root.dataset.theme =
      settings.theme === "eyecare" ? "eyecare" : dark ? "dark" : "light";
    root.dataset.motion = !system.animated ? "off" : settings.motion;
    root.dataset.transparent = String(system.transparent);
    root.dataset.material = String(system.material);
    root.lang = settings.language === "en" ? "en" : "zh-CN";
    const v = settings.glass / 100;
    root.style.setProperty("--glass-alpha", String(0.16 + v * 0.84));
    root.style.setProperty("--shell-alpha", String(0.12 + v * 0.88));
    root.style.setProperty("--glass-blur", `${12 + v * 18}px`);
    root.style.setProperty("--glass-sat", `${210 - v * 60}%`);
    root.style.setProperty("--speed", String(1 / settings.speed));
  }, [settings, system]);
  const t = useCallback(
    (key: string, values?: any) => tr(settings.language, key, values),
    [settings.language],
  );
  const saveSettings = async (s: Settings) => {
    const value = await window.zfe.call<Settings>("settings", s);
    setSettings(value);
    return value;
  };
  const sync = async (rebuild = false) => {
    try {
      await window.zfe.call(rebuild ? "rebuild" : "sync");
    } catch (e) {
      fail(e, "sync");
    }
  };
  const files = async (action: string, refs: any[]) => {
    try {
      const value = await window.zfe.call("file-action", { action, refs });
      if (action !== "copy")
        notify({
          kind: "success",
          message:
            action === "open" || action === "reveal" || action === "folder"
              ? "available"
              : "card_copied",
        });
      return value;
    } catch (e) {
      fail(e, action === "copy" ? "copy" : undefined);
    }
  };
  return {
    settings,
    setSettings,
    saveSettings,
    meta,
    rows,
    total,
    filters,
    setFilters,
    feedback,
    notify,
    fail,
    t,
    loaded,
    searching,
    transparencyReduced: !system.transparent,
    sync,
    files,
    refresh: () => setEpoch((v) => v + 1),
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;

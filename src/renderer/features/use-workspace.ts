// 合并过期查询，所有回执与设置统一流转。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  defaults,
  emptySearch,
  type Settings,
  type Meta,
  type Search,
  type Feedback,
} from "../../shared/models";
import { tr } from "../i18n";
import { useFileActions } from "./use-file-actions";
import { MAIN_PAGE_SIZE, QUICK_PAGE_SIZE } from "../../shared/search";
import { usePaperPages } from "./use-paper-pages";
export function useWorkspace() {
  const quick = location.hash === "#quick";
  const [settings, setSettings] = useState<Settings>(structuredClone(defaults)),
    [meta, setMeta] = useState<Meta>({
      instance: "",
      libraries: [],
      collections: [],
      count: 0,
      lastSync: "",
      warning: "",
    }),
    [filters, setFilters] = useState<Search>({
      ...emptySearch,
      limit: quick ? QUICK_PAGE_SIZE : MAIN_PAGE_SIZE,
    }),
    [feedback, setFeedback] = useState<Feedback>({ kind: "idle", message: "" }),
    [system, setSystem] = useState({
      dark: false,
      transparent: true,
      animated: true,
      material: false,
    }),
    [epoch, setEpoch] = useState(0),
    [loaded, setLoaded] = useState(false);
  const query = useMemo(() => ({ filters, epoch }), [filters, epoch]),
    reset = useRef<ReturnType<typeof setTimeout>>(undefined);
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
    let metaChanged = false,
      settingsChanged = false;
    const applySettings = (value: Settings) => {
      setSettings(value);
      setFilters((f) =>
        f.sort === value.sort && f.descending === value.descending
          ? f
          : { ...f, sort: value.sort, descending: value.descending },
      );
    };
    void window.zfe
      .call("boot")
      .then((data) => {
        if (!settingsChanged) applySettings(data.settings);
        if (!metaChanged) setMeta(data.meta);
        setSystem(data.system);
        setLoaded(true);
        if (data.meta.warning)
          notify({ kind: "error", message: data.meta.warning });
      })
      .catch(fail);
    const off = window.zfe.onEvent((e) => {
      if (e.type === "feedback") notify(e.data);
      if (e.type === "changed") {
        metaChanged = true;
        setMeta(e.data);
        setEpoch((v) => v + 1);
      }
      if (e.type === "settings") {
        settingsChanged = true;
        applySettings(e.data);
      }
      if (e.type === "system") setSystem(e.data);
      if (e.type === "visibility")
        document.documentElement.dataset.paused = String(!e.data);
    });
    return () => {
      off();
      clearTimeout(reset.current);
    };
  }, [fail, notify]);
  const searchFailed = useCallback(
    (error: unknown) => fail(error, "search"),
    [fail],
  );
  const clearSearchError = useCallback(
    () =>
      setFeedback((f) =>
        f.kind === "error" && f.retry === "search"
          ? { kind: "idle", message: "" }
          : f,
      ),
    [],
  );
  const pages = usePaperPages(
    query,
    loaded,
    quick,
    searchFailed,
    clearSearchError,
  );
  const refresh = () => setEpoch((v) => v + 1);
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
  const fileActions = useFileActions(notify, fail);
  return {
    settings,
    setSettings,
    saveSettings,
    meta,
    ...pages,
    filters,
    setFilters,
    feedback,
    notify,
    fail,
    t,
    loaded,
    query,
    transparencyReduced: !system.transparent,
    sync,
    ...fileActions,
    refresh,
    retrySearch: pages.expired ? refresh : pages.retryPage,
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;

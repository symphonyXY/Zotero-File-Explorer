// 工作区全局状态：同步系统材质、Apple OS 27 令牌与 4 款系统强调色，精确控制重渲染依赖。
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
    [maximized, setMaximized] = useState(false),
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
        2800,
      );
  }, []);

  const fail = useCallback(
    (e: any, retry?: Feedback["retry"]) =>
      notify({ kind: "error", message: e?.message || "api_error", retry }),
    [notify],
  );

  const applyBoot = useCallback(
    (data: any, flags: { settingsChanged: boolean; metaChanged: boolean }) => {
      if (!flags.settingsChanged && data.settings) {
        setSettings(data.settings);
        setFilters((f) =>
          f.sort === data.settings.sort &&
          f.descending === data.settings.descending
            ? f
            : {
                ...f,
                sort: data.settings.sort,
                descending: data.settings.descending,
              },
        );
      }
      if (!flags.metaChanged && data.meta) setMeta(data.meta);
      if (data.system) setSystem(data.system);
      if (typeof data.maximized === "boolean") setMaximized(data.maximized);
      setLoaded(true);
      if (data.meta?.warning)
        notify({ kind: "error", message: data.meta.warning });
    },
    [notify],
  );

  useEffect(() => {
    const flags = { metaChanged: false, settingsChanged: false };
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
      .then((data) => applyBoot(data, flags))
      .catch(fail);

    const off = window.zfe.onEvent((e) => {
      if (e.type === "feedback") notify(e.data);
      if (e.type === "changed") {
        flags.metaChanged = true;
        setMeta(e.data);
        setEpoch((v) => v + 1);
      }
      if (e.type === "settings") {
        flags.settingsChanged = true;
        applySettings(e.data);
      }
      if (e.type === "system") setSystem(e.data);
      if (e.type === "maximized") setMaximized(Boolean(e.data));
      if (e.type === "worker-restarted") {
        void window.zfe
          .call("boot")
          .then((data) => {
            applyBoot(data, { metaChanged: false, settingsChanged: false });
            setEpoch((v) => v + 1);
          })
          .catch(fail);
      }
      if (e.type === "visibility")
        document.documentElement.dataset.paused = String(!e.data);
    });
    return () => {
      off();
      clearTimeout(reset.current);
    };
  }, [applyBoot, fail, notify]);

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
  const refresh = useCallback(() => setEpoch((v) => v + 1), []);

  // 仅在外观相关字段变化时写入根节点属性，避免拖拽侧栏/列宽每像素重算全局样式。
  useEffect(() => {
    const root = document.documentElement;
    const isDark =
      settings.theme === "system" ? system.dark : settings.theme !== "light";
    const resolvedTheme =
      settings.theme === "eyecare" ? "eyecare" : isDark ? "dark" : "light";
    root.dataset.theme = resolvedTheme;
    root.dataset.palette = settings.palette ?? "blue";
    root.dataset.motion = !system.animated ? "off" : settings.motion;
    root.dataset.transparent = String(system.transparent);
    root.dataset.material = String(system.material);
    root.lang = settings.language === "en" ? "en" : "zh-CN";

    // Apple OS 27 Clear(0) → Regular(50) → Tinted(100) 精确光学参数曲线
    const v = Math.max(0, Math.min(1, settings.glass / 100));
    const baseAlpha = resolvedTheme === "light" ? 0.34 : 0.32;
    const glassAlpha = Number((baseAlpha + v * 0.56).toFixed(2));
    const shellAlpha = Number((0.28 + v * 0.68).toFixed(2));
    root.style.setProperty("--glass-alpha", String(glassAlpha));
    root.style.setProperty("--shell-alpha", String(shellAlpha));
    root.style.setProperty("--glass-blur", `${(15 + v * 15).toFixed(1)}px`);
    root.style.setProperty("--glass-sat", `${Math.round(210 - v * 65)}%`);
    root.style.setProperty("--rim-alpha", (0.78 - v * 0.44).toFixed(2));
    root.style.setProperty("--speed", String(1 / settings.speed));
  }, [
    settings.theme,
    settings.palette,
    settings.motion,
    settings.glass,
    settings.speed,
    settings.language,
    system.dark,
    system.animated,
    system.transparent,
    system.material,
  ]);

  const t = useCallback(
    (key: string, values?: any) => tr(settings.language, key, values),
    [settings.language],
  );

  const saveSettings = useCallback(async (s: Settings) => {
    const value = await window.zfe.call<Settings>("settings", s);
    setSettings(value);
    return value;
  }, []);

  const sync = useCallback(
    async (rebuild = false) => {
      try {
        await window.zfe.call(rebuild ? "rebuild" : "sync");
      } catch (e) {
        fail(e, "sync");
      }
    },
    [fail],
  );

  const fileActions = useFileActions(notify, fail);
  const dismissFeedback = useCallback(() => {
    clearTimeout(reset.current);
    setFeedback({ kind: "idle", message: "" });
    fileActions.clearReceipt();
  }, [fileActions.clearReceipt]);

  return {
    settings,
    setSettings,
    saveSettings,
    meta,
    ...pages,
    filters,
    setFilters,
    feedback,
    dismissFeedback,
    notify,
    fail,
    t,
    loaded,
    maximized,
    query,
    transparencyReduced: !system.transparent,
    sync,
    ...fileActions,
    refresh,
    retrySearch: pages.expired ? refresh : pages.retryPage,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;

// macOS 风格分区设置中心：左侧清朗导航 + 右侧纯净卡片，覆盖外观四强调色、速览卡备份、连接授权与安全边界。
import { useEffect, useRef, useState } from "react";
import {
  X,
  Palette,
  Link2,
  SlidersHorizontal,
  FolderSearch,
  Check,
  NotebookPen,
  ShieldCheck,
  Download,
  Trash2,
  KeyRound,
  Monitor,
  Sun,
  Moon,
  Eye,
} from "lucide-react";
import {
  Button,
  GlassSelect,
  IconButton,
  Segmented,
  Slider,
  Switch,
} from "../components/controls";
import { useFocusScope } from "../components/focus-scope";
import type { Workspace } from "./use-workspace";
import type {
  AccentPalette,
  Settings as SettingsData,
} from "../../shared/models";
import { builtinCardTemplates } from "../../shared/cards";
import { RulesEditor } from "./rules-editor";

type SettingsTab = "appearance" | "cards" | "connection" | "rules" | "security";

const PALETTES: { id: AccentPalette; swatch: string }[] = [
  { id: "blue", swatch: "#006CE0" },
  { id: "indigo", swatch: "#5856D6" },
  { id: "teal", swatch: "#007A87" },
  { id: "graphite", swatch: "#1D1D1F" },
];

const THEMES: {
  id: SettingsData["theme"];
  key: string;
  Icon: typeof Sun;
}[] = [
  { id: "system", key: "system", Icon: Monitor },
  { id: "light", key: "light", Icon: Sun },
  { id: "dark", key: "dark", Icon: Moon },
  { id: "eyecare", key: "eyecare", Icon: Eye },
];

/** 将按键事件规范化为合法 Electron GlobalShortcut 加速器，拦截非法按键与空白键。 */
function formatAccelerator(e: React.KeyboardEvent<HTMLInputElement>): string | null {
  if (!e.ctrlKey && !e.altKey && !e.metaKey) return null;
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  let mainKey = "";
  if (/^Key[A-Z]$/.test(e.code)) mainKey = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) mainKey = e.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(e.code)) mainKey = e.code;
  else if (e.code === "Space") mainKey = "Space";
  else return null;
  return [
    e.ctrlKey ? "Ctrl" : "",
    e.altKey ? "Alt" : "",
    e.shiftKey ? "Shift" : "",
    e.metaKey ? "Super" : "",
    mainKey,
  ]
    .filter(Boolean)
    .join("+");
}

export function Settings({ ws, close }: { ws: Workspace; close: () => void }) {
  const original = useRef(structuredClone(ws.settings));
  const [draft, setDraft] = useState(() => structuredClone(ws.settings));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<SettingsTab>("appearance");
  const [authStatus, setAuthStatus] = useState<{
    authorized: boolean;
    remembered: boolean;
  }>({ authorized: false, remembered: false });
  const scope = useRef<HTMLDivElement>(null);

  const cancel = () => {
    ws.setSettings(original.current);
    close();
  };
  useFocusScope(scope, cancel);

  useEffect(() => {
    void window.zfe
      .call<{ authorized: boolean; remembered: boolean }>("card-auth-status")
      .then(setAuthStatus)
      .catch(() => {});
  }, []);

  const change = <K extends keyof SettingsData>(
    key: K,
    value: SettingsData[K],
  ) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (
      ["language", "theme", "palette", "glass", "motion", "speed"].includes(
        key,
      )
    )
      ws.setSettings({ ...ws.settings, [key]: value });
  };

  const { t } = ws;

  const save = async () => {
    setBusy(true);
    try {
      await ws.saveSettings(draft);
      ws.notify({ kind: "success", message: "settings_saved" });
      close();
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  };

  const detect = async () => {
    setBusy(true);
    try {
      const result = await window.zfe.call("detect");
      setDraft({
        ...draft,
        dataDirectory: result.directories[0] || draft.dataDirectory,
        attachmentBase: result.base || draft.attachmentBase,
      });
      setStatus(
        result.directories.length
          ? "directory_detected"
          : "directory_detect_none",
      );
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  };

  const pick = async (field: "dataDirectory" | "attachmentBase") => {
    try {
      const value = await window.zfe.call<string>("pick-directory");
      if (value) change(field, value);
    } catch (e) {
      ws.fail(e);
    }
  };

  const revokeAuth = async () => {
    setBusy(true);
    try {
      await window.zfe.call("card-auth-revoke");
      setAuthStatus({ authorized: false, remembered: false });
      setStatus("auth_revoked");
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  };

  const exportAllCards = async () => {
    setBusy(true);
    try {
      const res = await window.zfe.call<{ count: number }>("card-export", {
        all: true,
      });
      if (res.count > 0)
        ws.notify({
          kind: "success",
          message: "card_exported",
          detail: String(res.count),
        });
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: "autostart" | "closeToTray", label: string) => (
    <div className="setting-row">
      <span>{t(label)}</span>
      <Switch
        value={draft[key]}
        label={t(label)}
        onChange={(v) => change(key, v)}
      />
    </div>
  );

  const navItems: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "appearance",
      label: t("settings_appearance"),
      icon: <Palette size={16} />,
    },
    {
      id: "cards",
      label: t("settings_cards"),
      icon: <NotebookPen size={16} />,
    },
    {
      id: "connection",
      label: t("settings_connection"),
      icon: <Link2 size={16} />,
    },
    {
      id: "rules",
      label: t("rules"),
      icon: <SlidersHorizontal size={16} />,
    },
    {
      id: "security",
      label: t("settings_security"),
      icon: <ShieldCheck size={16} />,
    },
  ];

  const allTemplates = [
    ...builtinCardTemplates(draft.language === "en"),
    ...draft.customCardTemplates,
  ];
  const glassPreset =
    draft.glass <= 15 ? "clear" : draft.glass >= 85 ? "tinted" : "regular";

  return (
    <div className="modal-backdrop settings-backdrop" onClick={cancel}>
      <div
        ref={scope}
        className="settings-panel glass-rim"
        role="dialog"
        aria-modal="true"
        aria-label={t("settings")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-body">
          <aside className="settings-nav">
            <h2>{t("settings")}</h2>
            <nav>
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`settings-nav-item ${tab === item.id ? "active" : ""}`}
                  onClick={() => setTab(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </aside>

          <div className="settings-content">
            <header className="settings-content-head">
              <h3>{navItems.find((i) => i.id === tab)?.label}</h3>
              <IconButton
                data-close-button="true"
                label={t("close")}
                onClick={cancel}
              >
                <X size={17} />
              </IconButton>
            </header>

            <div className="settings-scroll">
              {tab === "appearance" && (
                <div className="settings-stack settings-zone">
                  <div className="setting-group">
                    <div className="setting-field">
                      <span className="field-title">{t("theme")}</span>
                      <div
                        className="theme-cards"
                        role="radiogroup"
                        aria-label={t("theme")}
                      >
                        {THEMES.map(({ id, key, Icon }) => {
                          const active = draft.theme === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`theme-card ${active ? "active" : ""}`}
                              onClick={() => change("theme", id)}
                            >
                              <span
                                className={`theme-thumb theme-thumb-${id}`}
                                aria-hidden="true"
                              >
                                <i className="thumb-side" />
                                <i className="thumb-main">
                                  <em />
                                  <em />
                                  <em />
                                </i>
                              </span>
                              <span className="theme-card-label">
                                <Icon size={13} />
                                <span>{t(key)}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="setting-field">
                      <span className="field-title">{t("palette_label")}</span>
                      <div
                        className="palette-swatches"
                        role="radiogroup"
                        aria-label={t("palette_label")}
                      >
                        {PALETTES.map((p) => {
                          const active = (draft.palette ?? "blue") === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`palette-swatch ${active ? "active" : ""}`}
                              onClick={() => change("palette", p.id)}
                            >
                              <i style={{ background: p.swatch }} />
                              <span>{t("palette_" + p.id)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="setting-row setting-divider">
                      <span className="field-title">{t("language")}</span>
                      <Segmented
                        compact
                        value={draft.language}
                        onChange={(v) =>
                          change("language", v as SettingsData["language"])
                        }
                        items={[
                          { id: "zh_CN", label: "简体中文" },
                          { id: "en", label: "English" },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="setting-group">
                    <div className="setting-row">
                      <span className="field-title">{t("glass_tint")}</span>
                      <Segmented
                        compact
                        value={glassPreset}
                        onChange={(preset) => {
                          const nextGlass =
                            preset === "clear"
                              ? 0
                              : preset === "tinted"
                                ? 100
                                : 50;
                          change("glass", nextGlass);
                        }}
                        items={[
                          { id: "clear", label: t("glass_preset_clear") },
                          { id: "regular", label: t("glass_preset_regular") },
                          { id: "tinted", label: t("glass_preset_tinted") },
                        ]}
                      />
                    </div>

                    <Slider
                      hideLabel
                      label={t("glass_tint")}
                      value={100 - draft.glass}
                      onChange={(v) => change("glass", 100 - v)}
                    />
                    <div className="slider-scale">
                      <span>{t("glass_solid")}</span>
                      <span>{t("glass_clear")}</span>
                    </div>
                    {ws.transparencyReduced && (
                      <p className="setting-hint">
                        {t("glass_system_disabled")}
                      </p>
                    )}

                    <div className="setting-row setting-divider">
                      <span className="field-title">{t("motion_short")}</span>
                      <Segmented
                        compact
                        value={draft.motion}
                        onChange={(v) =>
                          change("motion", v as SettingsData["motion"])
                        }
                        items={[
                          { id: "full", label: t("motion_full_short") },
                          { id: "reduced", label: t("motion_reduced_short") },
                          { id: "off", label: t("motion_off_short") },
                        ]}
                      />
                    </div>
                    <Slider
                      label={t("animation_speed")}
                      value={draft.speed}
                      min={0.5}
                      max={2}
                      step={0.1}
                      onChange={(v) => change("speed", v)}
                    />
                  </div>
                </div>
              )}

              {tab === "cards" && (
                <div className="settings-stack">
                  <div className="setting-group">
                    <div className="setting-row">
                      <span className="field-title">{t("card_templates")}</span>
                      <GlassSelect<string>
                        className="compact-select"
                        label={t("card_templates")}
                        value={draft.defaultCardTemplate}
                        onChange={(v) => change("defaultCardTemplate", v)}
                        options={allTemplates.map((tpl) => ({
                          value: tpl.id,
                          label: tpl.name,
                        }))}
                      />
                    </div>

                    {draft.customCardTemplates.length > 0 && (
                      <div className="settings-custom-templates">
                        {draft.customCardTemplates.map((tpl) => (
                          <div key={tpl.id} className="setting-row">
                            <span>{tpl.name}</span>
                            <IconButton
                              label={t("card_delete_template")}
                              onClick={() => {
                                const remaining =
                                  draft.customCardTemplates.filter(
                                    (x) => x.id !== tpl.id,
                                  );
                                setDraft({
                                  ...draft,
                                  customCardTemplates: remaining,
                                  defaultCardTemplate:
                                    draft.defaultCardTemplate === tpl.id
                                      ? "quick"
                                      : draft.defaultCardTemplate,
                                });
                              }}
                            >
                              <Trash2 size={14} />
                            </IconButton>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="setting-group">
                    <div className="setting-row">
                      <span>{t("card_export_all")}</span>
                      <Button busy={busy} onClick={() => void exportAllCards()}>
                        <Download size={14} />
                        {t("card_export_one")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {tab === "connection" && (
                <div className="settings-stack">
                  <div className="setting-group">
                    <label className="setting-field">
                      <span className="field-title">{t("api_url")}</span>
                      <div className="path-field">
                        <input
                          value={draft.apiUrl}
                          onChange={(e) => change("apiUrl", e.target.value)}
                        />
                        <Button
                          busy={busy}
                          onClick={() => {
                            setBusy(true);
                            void window.zfe
                              .call("probe", { apiUrl: draft.apiUrl })
                              .then(() => setStatus("connected"))
                              .catch((e) => setStatus(e.message))
                              .finally(() => setBusy(false));
                          }}
                        >
                          <Check size={14} />
                          {t("connection_test")}
                        </Button>
                        <Button busy={busy} onClick={() => void detect()}>
                          <FolderSearch size={14} />
                          {t("detect")}
                        </Button>
                      </div>
                    </label>

                    {(["dataDirectory", "attachmentBase"] as const).map(
                      (field, i) => (
                        <label className="setting-field" key={field}>
                          <span className="field-title">
                            {t(i ? "attachment_base" : "data_directory")}
                          </span>
                          <div className="path-field">
                            <input
                              value={draft[field]}
                              onChange={(e) => change(field, e.target.value)}
                            />
                            <Button onClick={() => void pick(field)}>
                              {t("browse")}
                            </Button>
                          </div>
                        </label>
                      ),
                    )}
                  </div>

                  <div className="setting-group">
                    <div className="setting-row">
                      <div className="auth-inline-info">
                        <KeyRound size={15} />
                        <div>
                          <strong>{t("auth_section_title")}</strong>
                          <small>
                            {t(
                              authStatus.authorized
                                ? "auth_status_active"
                                : "auth_status_inactive",
                            )}
                          </small>
                        </div>
                      </div>
                      <Button
                        disabled={!authStatus.authorized || busy}
                        onClick={() => void revokeAuth()}
                      >
                        {t("auth_revoke")}
                      </Button>
                    </div>
                  </div>

                  <div className="setting-group">
                    <div className="setting-row">
                      <span className="field-title">{t("hotkey")}</span>
                      <input
                        className="compact-input"
                        aria-label={t("hotkey")}
                        value={draft.hotkey}
                        onChange={(e) => change("hotkey", e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Tab" || e.key === "Escape") return;
                          const acc = formatAccelerator(e);
                          if (acc) {
                            e.preventDefault();
                            change("hotkey", acc);
                          }
                        }}
                      />
                    </div>
                    <div className="setting-row">
                      <span className="field-title">{t("poll_hint")}</span>
                      <input
                        className="compact-input narrow"
                        aria-label={t("poll_hint")}
                        type="number"
                        min={15}
                        max={86400}
                        value={draft.pollSeconds}
                        onChange={(e) =>
                          change("pollSeconds", Number(e.target.value))
                        }
                      />
                    </div>
                    {toggle("autostart", "autostart")}
                    {toggle("closeToTray", "close_to_tray")}
                  </div>
                </div>
              )}

              {tab === "rules" && (
                <RulesEditor
                  rules={draft.rules}
                  onChange={(v) => change("rules", v)}
                  t={t}
                />
              )}

              {tab === "security" && (
                <div className="settings-stack">
                  <div className="setting-group about-card">
                    <img
                      src={
                        new URL("../../../assets/icons/app.png", import.meta.url)
                          .href
                      }
                      alt=""
                    />
                    <div>
                      <strong>{t("app")}</strong>
                      <small>Windows x64 · Offline</small>
                    </div>
                  </div>
                  <div className="setting-group security-list">
                    <div className="security-item">
                      <ShieldCheck size={16} />
                      <p>{t("security_boundary_1")}</p>
                    </div>
                    <div className="security-item">
                      <ShieldCheck size={16} />
                      <p>{t("security_boundary_2")}</p>
                    </div>
                    <div className="security-item">
                      <ShieldCheck size={16} />
                      <p>{t("security_boundary_3")}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <footer className="settings-footer">
              {status && <p role="status">{t(status)}</p>}
              <Button onClick={cancel}>{t("cancel")}</Button>
              <Button primary busy={busy} onClick={() => void save()}>
                {t("save")}
              </Button>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

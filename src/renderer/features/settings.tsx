import { useRef, useState } from "react";
import {
  X,
  Palette,
  Link2,
  SlidersHorizontal,
  FolderSearch,
  Check,
} from "lucide-react";
import {
  Button,
  IconButton,
  Segmented,
  Slider,
  Switch,
} from "../components/controls";
import { useFocusScope } from "../components/focus-scope";
import type { Workspace } from "./use-workspace";
import type { Settings as SettingsData } from "../../shared/models";
import { RulesEditor } from "./rules-editor";
export function Settings({ ws, close }: { ws: Workspace; close: () => void }) {
  const original = useRef(structuredClone(ws.settings)),
    [draft, setDraft] = useState(structuredClone(ws.settings)),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [tab, setTab] = useState("appearance"),
    scope = useRef<HTMLDivElement>(null);
  const cancel = () => {
    ws.setSettings(original.current);
    close();
  };
  useFocusScope(scope, cancel);
  const change = <K extends keyof SettingsData>(
    key: K,
    value: SettingsData[K],
  ) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (["language", "theme", "glass", "motion", "speed"].includes(key))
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
  return (
    <div className="modal-backdrop settings-backdrop" onClick={cancel}>
      <div
        ref={scope}
        className="settings-panel glass"
        role="dialog"
        aria-modal="true"
        aria-label={t("settings")}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">CONTROL CENTER</span>
            <h2>{t("settings")}</h2>
          </div>
          <IconButton label={t("close")} onClick={cancel}>
            <X size={18} />
          </IconButton>
        </header>
        <div className="settings-tabs">
          <Segmented
            value={tab}
            onChange={setTab}
            items={[
              { id: "appearance", label: t("settings_appearance") },
              { id: "connection", label: t("settings_connection") },
              { id: "rules", label: t("rules") },
            ]}
          />
        </div>
        <div className="settings-zones">
          <section
            className={`settings-zone ${tab === "appearance" ? "focused" : ""}`}
          >
            <div className="setting-section-title">
              <div>
                <span className="zone-number">01</span>
                <h3>
                  <Palette size={17} />
                  {t("settings_appearance")}
                </h3>
              </div>
            </div>
            <p className="setting-hint">{t("appearance_hint")}</p>
            <label className="setting-field">
              {t("language")}
              <select
                value={draft.language}
                onChange={(e) =>
                  change("language", e.target.value as SettingsData["language"])
                }
              >
                <option value="zh_CN">简体中文</option>
                <option value="en">English</option>
              </select>
            </label>
            <label className="setting-field">
              {t("theme")}
              <select
                value={draft.theme}
                onChange={(e) =>
                  change("theme", e.target.value as SettingsData["theme"])
                }
              >
                {["system", "light", "dark", "eyecare"].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <div className="glass-sample">
              <span />
              <strong>Liquid Glass</strong>
              <small>
                {t(
                  draft.glass < 33
                    ? "glass_clear"
                    : draft.glass > 72
                      ? "glass_solid"
                      : "glass_standard_short",
                )}
              </small>
            </div>
            <Slider
              label={t("glass_tint")}
              value={100 - draft.glass}
              onChange={(v) => change("glass", 100 - v)}
            />
            <div className="slider-scale">
              <span>{t("glass_solid")}</span>
              <span>{t("glass_clear")}</span>
            </div>
            <p className="setting-hint">
              {t(
                ws.transparencyReduced ? "glass_system_disabled" : "glass_hint",
              )}
            </p>
            <label className="setting-field">
              {t("motion")}
              <select
                value={draft.motion}
                onChange={(e) =>
                  change("motion", e.target.value as SettingsData["motion"])
                }
              >
                {["full", "reduced", "off"].map((v) => (
                  <option key={v} value={v}>
                    {t("motion_" + v)}
                  </option>
                ))}
              </select>
            </label>
            <Slider
              label={t("animation_speed")}
              value={draft.speed}
              min={0.5}
              max={2}
              step={0.1}
              onChange={(v) => change("speed", v)}
            />
          </section>
          <section
            className={`settings-zone ${tab === "connection" ? "focused" : ""}`}
          >
            <div className="setting-section-title">
              <div>
                <span className="zone-number">02</span>
                <h3>
                  <Link2 size={17} />
                  {t("settings_connection")}
                </h3>
              </div>
            </div>
            <p className="setting-hint">{t("system_hint")}</p>
            <label className="setting-field">
              {t("api_url")}
              <input
                value={draft.apiUrl}
                onChange={(e) => change("apiUrl", e.target.value)}
              />
            </label>
            <div className="inline-actions">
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
            {(["dataDirectory", "attachmentBase"] as const).map((field, i) => (
              <label className="setting-field" key={field}>
                {t(i ? "attachment_base" : "data_directory")}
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
            ))}
            <label className="setting-field">
              {t("hotkey")}
              <input
                value={draft.hotkey}
                onChange={(e) => change("hotkey", e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Tab" || e.key === "Escape") return;
                  if (e.ctrlKey || e.altKey || e.metaKey) {
                    e.preventDefault();
                    if (!["Control", "Alt", "Shift", "Meta"].includes(e.key))
                      change(
                        "hotkey",
                        [
                          e.ctrlKey ? "Ctrl" : "",
                          e.altKey ? "Alt" : "",
                          e.shiftKey ? "Shift" : "",
                          e.metaKey ? "Super" : "",
                          e.key.toUpperCase(),
                        ]
                          .filter(Boolean)
                          .join("+"),
                      );
                  }
                }}
              />
            </label>
            <label className="setting-field">
              {t("poll_hint")}
              <input
                type="number"
                min={15}
                max={86400}
                value={draft.pollSeconds}
                onChange={(e) => change("pollSeconds", Number(e.target.value))}
              />
            </label>
            {toggle("autostart", "autostart")}
            {toggle("closeToTray", "close_to_tray")}
          </section>
          <section
            className={`settings-zone ${tab === "rules" ? "focused" : ""}`}
          >
            <RulesEditor
              rules={draft.rules}
              onChange={(v) => change("rules", v)}
              t={t}
            />
          </section>
        </div>
        <footer>
          {status && <p role="status">{t(status)}</p>}
          <Button onClick={cancel}>{t("cancel")}</Button>
          <Button primary busy={busy} onClick={() => void save()}>
            {t("save")}
          </Button>
        </footer>
      </div>
    </div>
  );
}

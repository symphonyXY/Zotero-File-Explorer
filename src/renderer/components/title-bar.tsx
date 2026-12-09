// Apple OS 27 一体化融合顶栏：无常驻装饰岛，精准切换侧栏提示与窗口最大化/还原图标。
import {
  Minus,
  Square,
  Copy as RestoreIcon,
  X,
  PanelLeft,
  PanelRight,
  Settings,
} from "lucide-react";
import { IconButton } from "./controls";

export function TitleBar({
  quick = false,
  maximized = false,
  sidebarOpen = true,
  toggleSide,
  toggleInspector,
  inspectorOpen,
  openSettings,
  title,
  countText,
  actions,
  t,
}: {
  quick?: boolean;
  maximized?: boolean;
  sidebarOpen?: boolean;
  toggleSide?: () => void;
  toggleInspector?: () => void;
  inspectorOpen?: boolean;
  openSettings?: () => void;
  title?: string;
  countText?: string;
  actions?: React.ReactNode;
  t: (k: string) => string;
}) {
  return (
    <header className="titlebar">
      <div className="title-left">
        {!quick && toggleSide && (
          <IconButton
            label={t(sidebarOpen ? "collapse_sidebar" : "expand_sidebar")}
            onClick={toggleSide}
          >
            <PanelLeft size={16} />
          </IconButton>
        )}
        {!quick && (
          <div className="titlebar-heading workspace-heading">
            <h1 className="titlebar-title">{title || t("app")}</h1>
            {countText && <p className="titlebar-count">{countText}</p>}
          </div>
        )}
      </div>
      {!quick && actions && <div className="title-actions main-actions">{actions}</div>}
      <div className="window-controls">
        {!quick && openSettings && (
          <IconButton label={t("settings")} onClick={openSettings}>
            <Settings size={15} />
          </IconButton>
        )}
        {!quick && toggleInspector && (
          <IconButton
            label={t("inspector_toggle")}
            aria-pressed={inspectorOpen}
            className={inspectorOpen ? "active-toggle" : ""}
            onClick={toggleInspector}
          >
            <PanelRight size={16} />
          </IconButton>
        )}
        {!quick && <span className="window-divider" aria-hidden="true" />}
        {!quick && (
          <IconButton
            label={t("window_minimize")}
            onClick={() => void window.zfe.call("window", "minimize")}
          >
            <Minus size={14} />
          </IconButton>
        )}
        {!quick && (
          <IconButton
            label={t("window_maximize")}
            onClick={() => void window.zfe.call("window", "maximize")}
          >
            {maximized ? <RestoreIcon size={12} /> : <Square size={12} />}
          </IconButton>
        )}
        <IconButton
          className="close"
          label={t(quick ? "hide_quick" : "window_close")}
          onClick={() =>
            void window.zfe.call("window", quick ? "hide" : "close")
          }
        >
          <X size={14} />
        </IconButton>
      </div>
    </header>
  );
}

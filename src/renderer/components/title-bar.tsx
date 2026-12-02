import {
  Minus,
  Square,
  X,
  PanelLeft,
  PanelRight,
  Settings2,
} from "lucide-react";
import { IconButton } from "./controls";
export function TitleBar({
  t,
  toggleSide,
  toggleInspector,
  inspectorOpen,
  quick = false,
  openSettings,
}: {
  t: (k: string, v?: any) => string;
  toggleSide?: () => void;
  toggleInspector?: () => void;
  inspectorOpen?: boolean;
  quick?: boolean;
  openSettings?: () => void;
}) {
  return (
    <header className="titlebar">
      <div className="title-left">
        {!quick && (
          <IconButton label={t("collapse_sidebar")} onClick={toggleSide}>
            <PanelLeft size={16} />
          </IconButton>
        )}
        <span className="wordmark">
          Zotero <b>File Explorer</b>
        </span>
      </div>
      <div className="window-controls">
        {openSettings && (
          <IconButton label={t("settings")} onClick={openSettings}>
            <Settings2 size={16} />
          </IconButton>
        )}
        {!quick && (
          <IconButton
            label={t("inspector_toggle")}
            aria-controls="paper-inspector"
            aria-expanded={inspectorOpen}
            disabled={!toggleInspector}
            onClick={toggleInspector}
          >
            <PanelRight size={16} />
          </IconButton>
        )}
        <IconButton
          label={t("window_minimize")}
          onClick={() => void window.zfe.call("window", "minimize")}
        >
          <Minus size={15} />
        </IconButton>
        <IconButton
          label={t("window_maximize")}
          onClick={() => void window.zfe.call("window", "maximize")}
        >
          <Square size={12} />
        </IconButton>
        <IconButton
          className="close"
          label={t("window_close")}
          onClick={() => void window.zfe.call("window", "close")}
        >
          <X size={16} />
        </IconButton>
      </div>
    </header>
  );
}

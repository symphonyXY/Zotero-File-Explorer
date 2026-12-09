// 文献右键菜单与判定详情弹层：补充空格大卡与 Markdown 导出，液态玻璃壳层呈现。
import {
  Copy,
  ExternalLink,
  MapPin,
  FolderOpen,
  FileText,
  NotebookPen,
  Maximize2,
  Download,
} from "lucide-react";
import { Button } from "../components/controls";
import type { TableRow } from "./paper-table";
import type { Workspace } from "./use-workspace";
import type { Paper } from "../../shared/models";

export function FileMenu({
  menu,
  ws,
  action,
  override,
  onCard,
  onQuickLook,
  onDetails,
}: {
  menu: { x: number; y: number; row: TableRow };
  ws: Workspace;
  action: (act: string, r: TableRow) => void;
  override: (r: TableRow, v: any) => Promise<void>;
  onCard: (p: Paper) => void;
  onQuickLook?: (p: Paper) => void;
  onDetails: (r: TableRow) => void;
}) {
  const { t } = ws;
  return (
    <div
      className="context-menu popover glass-rim"
      role="menu"
      style={{ left: menu.x, top: Math.max(56, menu.y) }}
    >
      {[
        ["copy_files", "copy", Copy],
        ["open", "open", ExternalLink],
        ["reveal", "reveal", MapPin],
        ["folder", "folder", FolderOpen],
        ["copy_paths", "paths", Copy],
        ["copy_names", "names", FileText],
      ].map(([label, act, Icon]: any) => (
        <button
          type="button"
          role="menuitem"
          key={act}
          onClick={() => action(act, menu.row)}
        >
          <Icon size={14} />
          {t(label)}
        </button>
      ))}
      <hr />
      {onQuickLook && (
        <button
          type="button"
          role="menuitem"
          onClick={() => onQuickLook(menu.row.paper)}
        >
          <Maximize2 size={14} />
          {t("card_quick_look")}
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => onCard(menu.row.paper)}
      >
        <NotebookPen size={14} />
        {t("open_studio")}
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          void window.zfe
            .call<{ count: number }>("card-export", { target: menu.row.paper })
            .then((res) => {
              if (res.count > 0)
                ws.notify({
                  kind: "success",
                  message: "card_exported",
                  detail: String(res.count),
                });
            })
            .catch(ws.fail);
        }}
      >
        <Download size={14} />
        {t("card_export_one")}
      </button>
      {menu.row.attachment && (
        <>
          <hr />
          {["original", "translated", "review", ""].map((state) => (
            <button
              type="button"
              role="menuitem"
              key={state}
              onClick={() => void override(menu.row, { state })}
            >
              {t(state ? "mark_" + state : "auto_classify")}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            disabled={menu.row.attachment.state !== "original"}
            onClick={() =>
              void window.zfe
                .call("override", {
                  paper: menu.row.paper,
                  target: menu.row.paper,
                  values: { primary: menu.row.attachment!.key },
                })
                .catch(ws.fail)
            }
          >
            {t("primary")}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void window.zfe
                .call<string>("pick-file")
                .then(async (path) => {
                  if (path) await override(menu.row, { path });
                })
                .catch(ws.fail);
            }}
          >
            {t("relocate")}
          </button>
        </>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => onDetails(menu.row)}
      >
        {t("details")}
      </button>
    </div>
  );
}

export function FileDetails({
  detail,
  t,
  close,
}: {
  detail: TableRow;
  t: (key: string) => string;
  close: () => void;
}) {
  return (
    <div className="modal-backdrop" onClick={() => close()}>
      <section
        className="detail-panel glass-rim"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{detail.paper.title}</h2>
        <dl>
          <dt>{t("path")}</dt>
          <dd>
            {detail.attachment?.path ??
              detail.paper.attachments.find(
                (a) => a.key === detail.paper.primary,
              )?.path ??
              t("no_path")}
          </dd>
          <dt>{t("reason")}</dt>
          <dd>{detail.attachment?.reason ?? "—"}</dd>
        </dl>
        <Button onClick={() => close()}>{t("close")}</Button>
      </section>
    </div>
  );
}

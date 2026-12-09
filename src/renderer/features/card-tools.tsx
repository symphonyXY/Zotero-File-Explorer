// 卡片工具栏：模板预览与应用、模块插入、Zotero 线索引入与离线 AI 提炼闭环。
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ClipboardCopy,
  ClipboardPaste,
  FileText,
  Highlighter,
  LayoutTemplate,
  Plus,
  Trash2,
} from "lucide-react";
import {
  appendCardSection,
  builtinCardTemplates,
  cardModules,
  extractTemplateStructure,
  hasCardContent,
  normalizeCardTemplate,
  parseCardBlocks,
  prepareNewCardText,
  serializeCardBlocks,
  validateCardTemplates,
  type CardTemplate,
} from "../../shared/cards";
import { Button, IconButton } from "../components/controls";
import type { Workspace } from "./use-workspace";

export function CardTools({
  ws,
  text,
  change,
  metadata,
  importClues,
  copyAiPrompt,
  toggleAiPaste,
  disabled,
  initial,
  moduleOpen,
  setModuleOpen,
  open,
  setOpen,
}: {
  ws: Workspace;
  text: string;
  change: (text: string) => void;
  metadata: () => void;
  importClues?: () => void;
  copyAiPrompt?: () => void;
  toggleAiPaste?: () => void;
  disabled: boolean;
  initial: boolean;
  moduleOpen: boolean;
  setModuleOpen: (value: boolean) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
}) {
  const { t, settings } = ws;
  const english = settings.language === "en";
  const builtins = builtinCardTemplates(english);
  const templates = [...builtins, ...settings.customCardTemplates];
  const [selected, setSelected] = useState(settings.defaultCardTemplate);
  const [pending, setPending] = useState<CardTemplate | null>(null);
  const [name, setName] = useState("");
  const [structureOnly, setStructureOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const moduleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPending(null);
  }, [text]);

  useEffect(() => {
    if (!moduleOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (!moduleRef.current?.contains(e.target as Node)) setModuleOpen(false);
    };
    document.addEventListener("pointerdown", onOutside, true);
    return () => document.removeEventListener("pointerdown", onOutside, true);
  }, [moduleOpen, setModuleOpen]);

  useEffect(() => {
    if (!open && !moduleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        setModuleOpen(false);
        setPending(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, moduleOpen, setOpen, setModuleOpen]);

  const chosen =
    templates.find((template) => template.id === selected) ?? templates[0];
  const previewSections = parseCardBlocks(chosen.content)
    .blocks.map((b) => b.title)
    .filter(Boolean);

  const save = async (
    custom: CardTemplate[],
    defaultId = settings.defaultCardTemplate,
  ) => {
    setBusy(true);
    setError("");
    try {
      validateCardTemplates(custom);
      await ws.saveSettings({
        ...settings,
        customCardTemplates: custom,
        defaultCardTemplate: defaultId,
      });
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const apply = (template: CardTemplate, append = false) => {
    const parsed = parseCardBlocks(template.content);
    change(
      append
        ? appendCardSection(text, serializeCardBlocks("", parsed.blocks))
        : prepareNewCardText(template.content),
    );
    setPending(null);
    setOpen(false);
  };

  return (
    <div className="card-tools-wrap">
      <div className="card-tools">
        <Button
          disabled={disabled}
          onClick={() => {
            setOpen(!open);
            setModuleOpen(false);
            setPending(null);
          }}
          aria-expanded={open}
        >
          <LayoutTemplate size={15} />
          {t("card_templates")}
          <ChevronDown size={13} />
        </Button>
        <div className="module-anchor" ref={moduleRef}>
          <Button
            disabled={disabled}
            onClick={() => {
              setModuleOpen(!moduleOpen);
              setOpen(false);
            }}
            aria-expanded={moduleOpen}
          >
            <Plus size={15} />
            {t("card_insert_module")}
            <ChevronDown size={13} />
          </Button>
          {moduleOpen && (
            <div
              className="module-menu popover"
              role="group"
              aria-label={t("card_insert_module")}
            >
              {cardModules(english).map((module) => (
                <button
                  type="button"
                  key={module.id}
                  disabled={disabled}
                  onClick={() => {
                    change(appendCardSection(text, module.content));
                    setModuleOpen(false);
                  }}
                >
                  {module.name}
                </button>
              ))}
              <button type="button" onClick={() => setModuleOpen(false)}>
                {t("cancel")}
              </button>
            </div>
          )}
        </div>
        <Button disabled={disabled} onClick={metadata}>
          <FileText size={15} />
          {t("card_insert_metadata")}
        </Button>
        {importClues && (
          <Button disabled={disabled} onClick={importClues}>
            <Highlighter size={15} />
            {t("card_import_clues")}
          </Button>
        )}
        {copyAiPrompt && (
          <Button disabled={disabled} onClick={copyAiPrompt}>
            <ClipboardCopy size={14} />
            {t("card_copy_ai_prompt")}
          </Button>
        )}
        {toggleAiPaste && (
          <Button disabled={disabled} onClick={toggleAiPaste}>
            <ClipboardPaste size={14} />
            {t("card_paste_ai")}
          </Button>
        )}
      </div>

      {open && (
        <div className="template-panel">
          <div
            className="template-list"
            role="group"
            aria-label={t("card_templates")}
          >
            {templates.map((template) => (
              <div
                className={`template-option ${chosen.id === template.id ? "selected" : ""}`}
                key={template.id}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelected(template.id);
                    setPending(null);
                  }}
                  aria-pressed={chosen.id === template.id}
                >
                  <span>{template.name}</span>
                  {settings.defaultCardTemplate === template.id && (
                    <small>{t("card_default")}</small>
                  )}
                </button>
                {template.id.startsWith("custom-") && (
                  <IconButton
                    label={t("card_delete_template")}
                    disabled={busy}
                    onClick={() => {
                      void save(
                        settings.customCardTemplates.filter(
                          (v) => v.id !== template.id,
                        ),
                        settings.defaultCardTemplate === template.id
                          ? "quick"
                          : settings.defaultCardTemplate,
                      );
                      setPending(null);
                    }}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                )}
              </div>
            ))}
          </div>

          <div className="template-controls">
            {previewSections.length > 0 && (
              <div className="template-preview-chips">
                {previewSections.map((sec, idx) => (
                  <span key={`${sec}-${idx}`} className="badge">
                    {sec}
                  </span>
                ))}
              </div>
            )}
            <div className="inline-actions">
              <Button
                disabled={disabled || busy}
                primary
                onClick={() =>
                  hasCardContent(text, [
                    ...builtinCardTemplates(),
                    ...builtinCardTemplates(true),
                    ...(initial ? settings.customCardTemplates : []),
                  ])
                    ? setPending(chosen)
                    : apply(chosen)
                }
              >
                {t("card_apply_template")}
              </Button>
              <Button
                disabled={busy || chosen.id === settings.defaultCardTemplate}
                onClick={() =>
                  void save(settings.customCardTemplates, chosen.id)
                }
              >
                {t("card_set_default")}
              </Button>
            </div>
            {pending && (
              <div
                className="template-confirm"
                role="group"
                aria-label={t("card_template_confirm")}
              >
                <p>{t("card_template_confirm")}</p>
                <div className="inline-actions">
                  <Button disabled={disabled} onClick={() => apply(pending)}>
                    {t("card_replace")}
                  </Button>
                  <Button
                    disabled={disabled}
                    onClick={() => apply(pending, true)}
                  >
                    {t("card_append")}
                  </Button>
                  <Button onClick={() => setPending(null)}>
                    {t("cancel")}
                  </Button>
                </div>
              </div>
            )}
            <form
              className="template-save"
              onSubmit={(e) => {
                e.preventDefault();
                const template = {
                  id: `custom-${crypto.randomUUID()}`,
                  name: name.trim(),
                  content: structureOnly
                    ? extractTemplateStructure(text)
                    : normalizeCardTemplate(text),
                };
                void save([...settings.customCardTemplates, template]).then(
                  (ok) => {
                    if (ok) {
                      setName("");
                      setSelected(template.id);
                    }
                  },
                );
              }}
            >
              <input
                aria-label={t("card_template_name")}
                placeholder={t("card_template_name")}
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                type="submit"
                disabled={
                  busy ||
                  !name.trim() ||
                  settings.customCardTemplates.length >= 30
                }
              >
                {t("card_save_template")}
              </Button>
              <label className="template-structure-check">
                <input
                  type="checkbox"
                  checked={structureOnly}
                  onChange={(e) => setStructureOnly(e.target.checked)}
                />
                <span>{t("card_save_structure_only")}</span>
              </label>
            </form>
            {error && <p role="alert">{t(error)}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

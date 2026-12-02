import { useEffect, useState } from "react";
import {
  ChevronDown,
  FileText,
  LayoutTemplate,
  Plus,
  Trash2,
} from "lucide-react";
import {
  appendCardSection,
  builtinCardTemplates,
  cardModules,
  hasCardContent,
  normalizeCardTemplate,
  parseCardBlocks,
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
  const [selected, setSelected] = useState(settings.defaultCardTemplate),
    [pending, setPending] = useState<CardTemplate | null>(null),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setPending(null);
  }, [text]);
  const chosen =
    templates.find((template) => template.id === selected) ?? templates[0];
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
        : template.content,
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
          <LayoutTemplate size={16} />
          {t("card_templates")}
          <ChevronDown size={13} />
        </Button>
        <div className="module-anchor">
          <Button
            disabled={disabled}
            onClick={() => {
              setModuleOpen(!moduleOpen);
              setOpen(false);
            }}
            aria-expanded={moduleOpen}
          >
            <Plus size={16} />
            {t("card_insert_module")}
            <ChevronDown size={13} />
          </Button>
          {moduleOpen && (
            <div
              className="module-menu"
              role="group"
              aria-label={t("card_insert_module")}
            >
              {cardModules(english).map((module) => (
                <button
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
              <button onClick={() => setModuleOpen(false)}>
                {t("cancel")}
              </button>
            </div>
          )}
        </div>
        <Button disabled={disabled} onClick={metadata}>
          <FileText size={16} />
          {t("card_insert_metadata")}
        </Button>
        <span className="card-tools-hint">{t("card_tools_hint")}</span>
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
                  content: normalizeCardTemplate(text),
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
            </form>
            {error && <p role="alert">{t(error)}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

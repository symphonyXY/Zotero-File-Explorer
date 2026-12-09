// 翻译过滤规则编辑器：自定义液态下拉选择与实时样本验证器。
import { useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, FlaskConical } from "lucide-react";
import { classify } from "../../shared/classification";
import { parseRecord, type Rule } from "../../shared/models";
import {
  Button,
  GlassSelect,
  IconButton,
  Switch,
} from "../components/controls";

export function RulesEditor({
  rules,
  onChange,
  t,
}: {
  rules: Rule[];
  onChange: (v: Rule[]) => void;
  t: (key: string) => string;
}) {
  const [filename, setFilename] = useState("paper.dual.pdf"),
    [title, setTitle] = useState("");
  const change = (i: number, p: Partial<Rule>) =>
    onChange(rules.map((r, j) => (i === j ? { ...r, ...p } : r)));
  const move = (i: number, delta: number) => {
    const next = [...rules];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    onChange(next);
  };
  const sample = parseRecord({
      key: "SAMPLE01",
      itemType: "attachment",
      filename,
      title,
      linkMode: "imported_file",
    }),
    [state, reason] = classify(sample, [], rules);

  return (
    <div className="settings-stack">
      <div className="setting-card-head">
        <div>
          <h3>{t("rules")}</h3>
          <p className="setting-hint">{t("rule_help")}</p>
        </div>
        <div className="inline-actions">
          <Button onClick={() => onChange([])}>{t("defaults")}</Button>
          <Button
            primary
            onClick={() =>
              onChange([
                ...rules,
                {
                  name: t("rule_unnamed"),
                  pattern: "*.zh.pdf",
                  target: "filename",
                  state: "translated",
                  enabled: true,
                },
              ])
            }
          >
            <Plus size={14} />
            {t("add")}
          </Button>
        </div>
      </div>

      <div className="rules-list">
        {!rules.length && <p className="empty-rules">{t("rules_empty")}</p>}
        {rules.map((r, i) => (
          <div className="rule-row" key={i}>
            <div className="rule-title">
              <Switch
                value={r.enabled}
                label={t("enabled")}
                onChange={(v) => change(i, { enabled: v })}
              />
              <input
                aria-label={t("name")}
                value={r.name}
                maxLength={120}
                onChange={(e) => change(i, { name: e.target.value })}
              />
              <IconButton
                label={t("move_up")}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={13} />
              </IconButton>
              <IconButton
                label={t("move_down")}
                disabled={i === rules.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={13} />
              </IconButton>
              <IconButton
                label={t("delete")}
                onClick={() => onChange(rules.filter((_, j) => j !== i))}
              >
                <Trash2 size={13} />
              </IconButton>
            </div>
            <div className="rule-fields">
              <input
                aria-label={t("pattern")}
                value={r.pattern}
                maxLength={256}
                onChange={(e) => change(i, { pattern: e.target.value })}
              />
              <GlassSelect<Rule["target"]>
                label={t("target")}
                value={r.target}
                onChange={(v) => change(i, { target: v })}
                options={[
                  { value: "filename", label: t("filename") },
                  { value: "title", label: t("attachment_title") },
                ]}
              />
              <GlassSelect<Rule["state"]>
                label={t("result")}
                value={r.state}
                onChange={(v) => change(i, { state: v })}
                options={[
                  { value: "original", label: t("original") },
                  { value: "translated", label: t("translated") },
                  { value: "review", label: t("review") },
                ]}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="rule-lab">
        <h4>
          <FlaskConical size={16} />
          {t("rule_sample")}
        </h4>
        <div className="rule-lab-inputs">
          <input
            aria-label={t("test_filename")}
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
          />
          <input
            aria-label={t("test_title")}
            value={title}
            placeholder={t("test_title")}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="lab-result">
          <span>{t("rule_result")}</span>
          <strong>{t(state)}</strong>
        </div>
        <small>
          {t(reason.split(":")[0])}
          {reason.includes(":")
            ? " · " + reason.split(":").slice(1).join(":")
            : ""}
        </small>
      </div>
    </div>
  );
}

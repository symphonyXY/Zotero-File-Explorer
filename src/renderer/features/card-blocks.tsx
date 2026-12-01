import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import {
  parseCardBlocks,
  serializeCardBlocks,
  type CardBlock,
} from "../../shared/cards";
import { Button, IconButton } from "../components/controls";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;
function AutoBody({
  value,
  disabled,
  label,
  change,
}: {
  value: string;
  disabled: boolean;
  label: string;
  change: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Hide only the Markdown boundary blank lines, retaining them on every edit.
  const leading = value.match(/^(?:\r?\n)+/)?.[0] ?? "";
  const trailing = value.slice(leading.length).match(/(?:\r?\n)+$/)?.[0] ?? "";
  const content = value.slice(leading.length, value.length - trailing.length);
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    const resize = () => {
      area.style.height = "0px";
      area.style.height = `${Math.max(100, area.scrollHeight + 2)}px`;
    };
    resize();
    let width = area.clientWidth;
    const observer = new ResizeObserver(() => {
      if (area.clientWidth !== width) {
        width = area.clientWidth;
        resize();
      }
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      value={content}
      disabled={disabled}
      spellCheck={false}
      onChange={(e) => change(leading + e.target.value + trailing)}
    />
  );
}
export function CardBlocks({
  text,
  change,
  disabled,
  t,
  insertModule,
}: {
  text: string;
  change: (text: string) => void;
  disabled: boolean;
  t: Translate;
  insertModule: () => void;
}) {
  const parse = (
    value: string,
  ): { frontmatter: string; blocks: CardBlock[] } => {
    const parsed = parseCardBlocks(value);
    return {
      ...parsed,
      blocks: parsed.blocks.map((b) => ({ ...b, id: crypto.randomUUID() })),
    };
  };
  const [parsed, setParsed] = useState(() => parse(text));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const lastText = useRef(text);
  useEffect(() => {
    if (lastText.current !== text) {
      setParsed(parse(text));
      setCollapsed(new Set());
      lastText.current = text;
    }
  }, [text]);
  const commit = (blocks: CardBlock[]) => {
    const next = { ...parsed, blocks };
    lastText.current = serializeCardBlocks(next.frontmatter, blocks);
    setParsed(next);
    change(lastText.current);
  };
  const edit = (id: string, patch: Partial<CardBlock>) =>
    commit(parsed.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const move = (index: number, direction: number) => {
    const blocks = [...parsed.blocks];
    [blocks[index], blocks[index + direction]] = [
      blocks[index + direction],
      blocks[index],
    ];
    commit(blocks);
  };
  return (
    <div className="blocks-editor">
      <div className="blocks-actions">
        <span>{t("card_sections", { count: parsed.blocks.length })}</span>
        <Button onClick={() => setCollapsed(new Set())}>
          {t("card_expand_all")}
        </Button>
        <Button
          onClick={() => setCollapsed(new Set(parsed.blocks.map((b) => b.id)))}
        >
          {t("card_collapse_all")}
        </Button>
      </div>
      {parsed.blocks.map((block, index) => (
        <section className="card-block" key={block.id}>
          <div className="block-heading">
            <IconButton
              label={t(
                collapsed.has(block.id) ? "card_expand" : "card_collapse",
              )}
              onClick={() =>
                setCollapsed((old) => {
                  const next = new Set(old);
                  next.has(block.id)
                    ? next.delete(block.id)
                    : next.add(block.id);
                  return next;
                })
              }
            >
              {collapsed.has(block.id) ? (
                <ChevronRight size={16} />
              ) : (
                <ChevronDown size={16} />
              )}
            </IconButton>
            <input
              aria-label={t("card_block_title")}
              placeholder={t("card_intro")}
              value={block.title}
              disabled={disabled}
              onChange={(e) =>
                edit(block.id, {
                  title: e.target.value,
                  level: block.level || 1,
                })
              }
            />
            <IconButton
              label={t("card_move_up")}
              disabled={disabled || index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp size={15} />
            </IconButton>
            <IconButton
              label={t("card_move_down")}
              disabled={disabled || index === parsed.blocks.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown size={15} />
            </IconButton>
            <IconButton
              label={t("card_delete_block")}
              disabled={disabled}
              onClick={() =>
                commit(parsed.blocks.filter((b) => b.id !== block.id))
              }
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
          {!collapsed.has(block.id) && (
            <AutoBody
              value={block.body}
              disabled={disabled}
              label={t("card_block_body")}
              change={(body) => edit(block.id, { body })}
            />
          )}
        </section>
      ))}
      <div className="blocks-footer">
        <Button
          disabled={disabled}
          onClick={() =>
            commit([
              ...parsed.blocks,
              {
                id: crypto.randomUUID(),
                title: t("card_new_section"),
                body: "\n\n",
                level: 1,
              },
            ])
          }
        >
          <Plus size={15} />
          {t("card_add_block")}
        </Button>
        <Button disabled={disabled} onClick={insertModule}>
          <Plus size={15} />
          {t("card_insert_module")}
        </Button>
      </div>
    </div>
  );
}

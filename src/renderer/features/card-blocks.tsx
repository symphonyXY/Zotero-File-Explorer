// 分块卡片编辑器：保留撤销历史与滚动位置，支持拖拽实时换序与 FLIP 弹簧动效及删除撤销。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  parseCardBlocks,
  serializeCardBlocks,
  type CardBlock,
} from "../../shared/cards";
import { Button, IconButton } from "../components/controls";

const FLIP_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** 判断当前环境是否允许播放位移过渡动效（严格尊重系统减弱动效与应用动效设置）。 */
function motionEnabled(): boolean {
  const pref = document.documentElement.dataset.motion;
  if (pref === "off" || pref === "reduced") return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

/** 将指定索引的笔记模块直接移动到目标索引；位置未变时返回原数组引用。 */
export function moveCardBlock<T>(
  blocks: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] | readonly T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= blocks.length ||
    toIndex < 0 ||
    toIndex >= blocks.length ||
    fromIndex === toIndex
  ) {
    return blocks;
  }
  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** 将指定索引的笔记模块重排到目标插入槽位（0..blocks.length）；无实际位置变化时返回原数组。 */
export function reorderCardBlocks<T>(
  blocks: readonly T[],
  fromIndex: number,
  targetSlot: number,
): T[] | readonly T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= blocks.length ||
    targetSlot < 0 ||
    targetSlot > blocks.length ||
    targetSlot === fromIndex ||
    targetSlot === fromIndex + 1
  ) {
    return blocks;
  }
  const insertAt = targetSlot > fromIndex ? targetSlot - 1 : targetSlot;
  return moveCardBlock(blocks, fromIndex, insertAt);
}

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** 自适应高度文本域：仅挂一次 ResizeObserver，调整高度时保护父容器滚动条不跳动。 */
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
  const leading = value.match(/^(?:\r?\n)+/)?.[0] ?? "";
  const trailing = value.slice(leading.length).match(/(?:\r?\n)+$/)?.[0] ?? "";
  const content = value.slice(leading.length, value.length - trailing.length);

  const resize = () => {
    const area = ref.current;
    if (!area) return;
    const scroller = area.closest(".studio-body") as HTMLElement | null;
    const prevScroll = scroller?.scrollTop ?? 0;
    area.style.height = "auto";
    area.style.height = `${Math.max(84, area.scrollHeight + 2)}px`;
    if (scroller && scroller.scrollTop !== prevScroll)
      scroller.scrollTop = prevScroll;
  };

  useLayoutEffect(() => {
    resize();
  }, [content]);

  useEffect(() => {
    const area = ref.current;
    if (!area) return;
    let width = area.clientWidth;
    const observer = new ResizeObserver(() => {
      if (area.clientWidth !== width) {
        width = area.clientWidth;
        resize();
      }
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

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
    prevBlocks?: CardBlock[],
  ): { frontmatter: string; blocks: CardBlock[] } => {
    const parsed = parseCardBlocks(value);
    // 尽量复用相同位置/标题的既有块 ID，防止外部插入模块时整页卸载丢失撤销栈。
    return {
      ...parsed,
      blocks: parsed.blocks.map((b, i) => ({
        ...b,
        id:
          prevBlocks?.[i]?.title === b.title
            ? prevBlocks[i].id
            : crypto.randomUUID(),
      })),
    };
  };

  const [parsed, setParsed] = useState(() => parse(text));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [deletedUndo, setDeletedUndo] = useState<{
    block: CardBlock;
    index: number;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const blockEls = useRef<Map<string, HTMLElement>>(new Map());
  const blocksRef = useRef<CardBlock[]>(parsed.blocks);
  blocksRef.current = parsed.blocks;
  const flipRectsRef = useRef<Map<string, number> | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    blockId: string;
    initialBlocks: CardBlock[];
    grabOffsetY: number;
    startClientY: number;
    lastClientY: number;
    maxScrollTop: number;
    active: boolean;
    cleanupListeners: () => void;
  } | null>(null);
  const lastText = useRef(text);

  useEffect(() => {
    if (lastText.current !== text) {
      setParsed((old) => parse(text, old.blocks));
      lastText.current = text;
    }
  }, [text]);

  const stopAutoScroll = () => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  };

  useEffect(
    () => () => {
      stopAutoScroll();
      dragRef.current?.cleanupListeners();
    },
    [],
  );

  /** 记录所有模块当前屏幕视觉顶部坐标，用于重排后的 FLIP 弹簧过渡。 */
  const snapshotPositions = () => {
    const map = new Map<string, number>();
    for (const [id, el] of blockEls.current.entries()) {
      map.set(id, el.getBoundingClientRect().top);
    }
    flipRectsRef.current = map;
  };

  /** 将正在拖拽的卡片以 GPU 位移 1:1 紧贴鼠标指针，并限制在模块列表边界内避免撑出空白滚动区。 */
  const applyDraggedTransform = (clientY: number) => {
    const drag = dragRef.current;
    const editor = editorRef.current;
    if (!drag?.active || !editor) return;
    const el = blockEls.current.get(drag.blockId);
    if (!el) return;
    const blocks = blocksRef.current;
    const firstEl = blockEls.current.get(blocks[0]?.id);
    const lastEl = blockEls.current.get(blocks[blocks.length - 1]?.id);
    const editorTop = editor.getBoundingClientRect().top;
    const desiredTop = clientY - drag.grabOffsetY;
    const layoutTop = editorTop + el.offsetTop;
    let dy = desiredTop - layoutTop;
    if (firstEl && lastEl) {
      const minDy = firstEl.offsetTop - el.offsetTop - 8;
      const maxDy =
        lastEl.offsetTop + lastEl.offsetHeight - (el.offsetTop + el.offsetHeight) + 8;
      dy = Math.max(minDy, Math.min(maxDy, dy));
    }
    el.style.transition = "none";
    el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.012)`;
  };

  /** 基于未变换真实布局中线实时检测换序，天然带滞回死区，不同高度卡片绝不抖动。 */
  const checkLiveSwap = (clientY: number) => {
    const drag = dragRef.current;
    const editor = editorRef.current;
    if (!drag?.active || !editor) return;
    const blocks = blocksRef.current;
    const curIdx = blocks.findIndex((b) => b.id === drag.blockId);
    if (curIdx < 0) return;
    const editorTop = editor.getBoundingClientRect().top;
    const localY = clientY - editorTop;

    let targetIdx = curIdx;
    while (targetIdx > 0) {
      const prevEl = blockEls.current.get(blocks[targetIdx - 1].id);
      if (!prevEl) break;
      if (localY < prevEl.offsetTop + prevEl.offsetHeight / 2) targetIdx--;
      else break;
    }
    if (targetIdx === curIdx) {
      while (targetIdx < blocks.length - 1) {
        const nextEl = blockEls.current.get(blocks[targetIdx + 1].id);
        if (!nextEl) break;
        if (localY > nextEl.offsetTop + nextEl.offsetHeight / 2) targetIdx++;
        else break;
      }
    }
    if (targetIdx !== curIdx) {
      snapshotPositions();
      const nextBlocks = moveCardBlock(blocks, curIdx, targetIdx) as CardBlock[];
      blocksRef.current = nextBlocks;
      setParsed((old) => ({ ...old, blocks: nextBlocks }));
    }
  };

  const commit = (blocks: CardBlock[]) => {
    const next = { ...parsed, blocks };
    lastText.current = serializeCardBlocks(next.frontmatter, blocks);
    blocksRef.current = blocks;
    setParsed(next);
    change(lastText.current);
  };

  const finishDrag = (commitOrder: boolean) => {
    const drag = dragRef.current;
    if (!drag) return;
    stopAutoScroll();
    drag.cleanupListeners();
    const draggedEl = blockEls.current.get(drag.blockId);
    const editor = editorRef.current;

    if (!drag.active) {
      dragRef.current = null;
      setDraggingId(null);
      return;
    }

    if (!commitOrder) {
      // Esc 取消：以当前全部视觉位置作起点，平滑弹回拖拽前顺序
      snapshotPositions();
      dragRef.current = null;
      setDraggingId(null);
      blocksRef.current = drag.initialBlocks;
      setParsed((old) => ({ ...old, blocks: drag.initialBlocks }));
      return;
    }

    // 正常松手：记录卡片落点偏差，在释放后平滑归位到目标槽位
    const visualTop = draggedEl?.getBoundingClientRect().top ?? 0;
    const layoutTop =
      editor && draggedEl
        ? editor.getBoundingClientRect().top + draggedEl.offsetTop
        : visualTop;
    const settleDy = visualTop - layoutTop;

    dragRef.current = null;
    setDraggingId(null);

    if (draggedEl) {
      if (motionEnabled()) {
        draggedEl.style.transition = "none";
        draggedEl.style.transform = `translate3d(0, ${settleDy}px, 0) scale(1.012)`;
        void draggedEl.offsetHeight;
        draggedEl.style.transition = `transform 220ms ${FLIP_EASE}`;
        draggedEl.style.transform = "";
      } else {
        draggedEl.style.transition = "";
        draggedEl.style.transform = "";
      }
    }

    const finalBlocks = blocksRef.current;
    const changed = finalBlocks.some(
      (b, idx) => drag.initialBlocks[idx]?.id !== b.id,
    );
    if (changed) commit(finalBlocks);
  };

  // 重排提交后的首帧同步 FLIP 弹簧动画 + 被拖卡片偏移重算（零闪烁）
  useLayoutEffect(() => {
    const prevMap = flipRectsRef.current;
    flipRectsRef.current = null;
    const drag = dragRef.current;
    const editor = editorRef.current;

    if (drag?.active) {
      applyDraggedTransform(drag.lastClientY);
    }

    if (!prevMap || !editor) return;
    const animate = motionEnabled();
    const editorTop = editor.getBoundingClientRect().top;
    const movedEls: HTMLElement[] = [];

    for (const block of parsed.blocks) {
      if (drag?.active && block.id === drag.blockId) continue;
      const el = blockEls.current.get(block.id);
      if (!el) continue;
      const prevTop = prevMap.get(block.id);
      if (prevTop === undefined) continue;
      const nextTop = editorTop + el.offsetTop;
      const dy = prevTop - nextTop;
      if (!animate || Math.abs(dy) < 0.5) {
        el.style.transition = "";
        el.style.transform = "";
        continue;
      }
      el.style.transition = "none";
      el.style.transform = `translate3d(0, ${dy}px, 0)`;
      movedEls.push(el);
    }

    if (movedEls.length) {
      void editor.offsetHeight;
      for (const el of movedEls) {
        el.style.transition = `transform 260ms ${FLIP_EASE}`;
        el.style.transform = "";
      }
    }
  }, [parsed.blocks]);

  const startEdgeAutoScroll = () => {
    if (scrollRafRef.current !== null) return;
    const tick = () => {
      const drag = dragRef.current;
      if (!drag?.active) {
        scrollRafRef.current = null;
        return;
      }
      const scroller = editorRef.current?.closest(".studio-body") as
        | HTMLElement
        | null;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        const edge = 48;
        let delta = 0;
        if (drag.lastClientY < rect.top + edge) {
          delta = -Math.ceil(((rect.top + edge - drag.lastClientY) / edge) * 10);
        } else if (drag.lastClientY > rect.bottom - edge) {
          delta = Math.ceil(((drag.lastClientY - (rect.bottom - edge)) / edge) * 10);
        }
        if (delta !== 0) {
          const prev = scroller.scrollTop;
          const next = Math.max(0, Math.min(drag.maxScrollTop, prev + delta));
          if (next !== prev) {
            scroller.scrollTop = next;
            checkLiveSwap(drag.lastClientY);
            applyDraggedTransform(drag.lastClientY);
          }
        }
      }
      scrollRafRef.current = requestAnimationFrame(tick);
    };
    scrollRafRef.current = requestAnimationFrame(tick);
  };

  const handleDragPointerDown = (
    blockId: string,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (disabled || parsed.blocks.length < 2 || e.button !== 0) return;
    const cardEl = blockEls.current.get(blockId);
    if (!cardEl) return;
    e.preventDefault();
    e.stopPropagation();

    dragRef.current?.cleanupListeners();

    const scroller = editorRef.current?.closest(".studio-body") as
      | HTMLElement
      | null;
    const maxScrollTop = scroller
      ? Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      : 0;

    const onMove = (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== ev.pointerId) return;
      drag.lastClientY = ev.clientY;
      if (!drag.active) {
        if (Math.abs(ev.clientY - drag.startClientY) < 4) return;
        drag.active = true;
        setDraggingId(drag.blockId);
        startEdgeAutoScroll();
      }
      checkLiveSwap(ev.clientY);
      applyDraggedTransform(ev.clientY);
    };
    const onUp = (ev: PointerEvent) => {
      if (dragRef.current?.pointerId !== ev.pointerId) return;
      finishDrag(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (dragRef.current?.pointerId !== ev.pointerId) return;
      finishDrag(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && dragRef.current) {
        ev.preventDefault();
        ev.stopPropagation();
        finishDrag(false);
      }
    };
    const onBlur = () => finishDrag(true);

    // 监听挂载在 window 上：实时换序移动 DOM 节点时绝不会丢失 Chromium 指针追踪。
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);

    const cleanupListeners = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
    };

    dragRef.current = {
      pointerId: e.pointerId,
      blockId,
      initialBlocks: [...blocksRef.current],
      grabOffsetY: e.clientY - cardEl.getBoundingClientRect().top,
      startClientY: e.clientY,
      lastClientY: e.clientY,
      maxScrollTop,
      active: false,
      cleanupListeners,
    };
  };

  const edit = (id: string, patch: Partial<CardBlock>) =>
    commit(parsed.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const move = (index: number, direction: number) => {
    snapshotPositions();
    const next = moveCardBlock(parsed.blocks, index, index + direction) as CardBlock[];
    if (next !== parsed.blocks) commit(next);
  };

  const removeBlock = (block: CardBlock, index: number) => {
    setDeletedUndo({ block, index });
    commit(parsed.blocks.filter((b) => b.id !== block.id));
  };

  const undoRemove = () => {
    if (!deletedUndo) return;
    const blocks = [...parsed.blocks];
    const at = Math.min(deletedUndo.index, blocks.length);
    blocks.splice(at, 0, deletedUndo.block);
    setDeletedUndo(null);
    commit(blocks);
  };

  return (
    <div
      ref={editorRef}
      className={`blocks-editor ${draggingId ? "is-reordering" : ""}`}
    >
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

      {deletedUndo && (
        <div className="undo-banner" role="status">
          <span>
            {t("card_undo_delete", {
              title: deletedUndo.block.title || t("card_intro"),
            })}
          </span>
          <Button onClick={undoRemove}>
            <RotateCcw size={13} />
            {t("card_undo")}
          </Button>
        </div>
      )}

      {parsed.blocks.map((block, index) => (
        <section
          key={block.id}
          ref={(el) => {
            if (el) blockEls.current.set(block.id, el);
            else blockEls.current.delete(block.id);
          }}
          className={`card-block ${draggingId === block.id ? "is-dragging" : ""}`}
          onTransitionEnd={(e) => {
            if (
              e.target === e.currentTarget &&
              e.propertyName === "transform" &&
              dragRef.current?.blockId !== block.id
            ) {
              e.currentTarget.style.transition = "";
            }
          }}
        >
          <div className="block-heading">
            <button
              type="button"
              className="block-drag-handle"
              aria-label={t("card_drag_reorder")}
              title={t("card_drag_reorder")}
              disabled={disabled || parsed.blocks.length < 2}
              onPointerDown={(e) => handleDragPointerDown(block.id, e)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && index > 0) {
                  e.preventDefault();
                  move(index, -1);
                } else if (
                  e.key === "ArrowDown" &&
                  index < parsed.blocks.length - 1
                ) {
                  e.preventDefault();
                  move(index, 1);
                }
              }}
            >
              <GripVertical size={15} />
            </button>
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
              label={t("card_delete_block")}
              disabled={disabled}
              onClick={() => removeBlock(block, index)}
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

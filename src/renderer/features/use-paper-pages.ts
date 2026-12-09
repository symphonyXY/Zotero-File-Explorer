// 分页检索 Hook：保留上一帧画面消除打字/点星标闪屏，同时严格隔离旧查询令牌防止误操作。
import { useCallback, useEffect, useRef, useState } from "react";
import type { Paper, Search } from "../../shared/models";

type Query = { filters: Search; epoch: number };
type Page = { rows: Paper[]; total: number; token: number };
type View = { query: Query; page?: Page; loading: boolean; error?: string };
const noRows: Paper[] = [];

export function usePaperPages(
  query: Query,
  loaded: boolean,
  quick: boolean,
  failed: (error: unknown) => void,
  recovered: () => void,
) {
  const [view, setView] = useState<View>();
  const lastGood = useRef<Page | undefined>(undefined);
  const prevText = useRef(query.filters.text);
  const next = useRef<(retry: boolean) => void>(undefined);

  useEffect(() => {
    if (!loaded) return;
    let active = true,
      busy = false,
      error = "",
      page: Page | undefined;
    const request = async (retry: boolean) => {
      if (!active || busy || (error && !retry)) return;
      if (page && (quick || page.rows.length >= page.total)) return;
      const offset = page?.rows.length ?? 0;
      busy = true;
      error = "";
      setView({ query, page, loading: true });
      try {
        const reply = await window.zfe.call<Page>("search", {
          ...query.filters,
          offset,
          ...(page && { token: page.token }),
        });
        if (!active) return;
        if (
          (page &&
            (reply.token !== page.token || reply.total !== page.total)) ||
          (offset < reply.total && !reply.rows.length)
        )
          throw Error("selection_changed");
        page = page ? { ...reply, rows: page.rows.concat(reply.rows) } : reply;
        lastGood.current = page;
        setView({ query, page, loading: false });
        recovered();
      } catch (reason) {
        if (active) {
          error = reason instanceof Error ? reason.message : "search_failed";
          setView({ query, page, loading: false, error });
          failed(reason);
        }
      } finally {
        busy = false;
      }
    };
    next.current = request;
    // 仅在搜索输入文本变化时做 110ms 防抖；同步、重定位、星标与筛选切换立即刷新，零延迟恢复操作令牌。
    const textChanged = query.filters.text !== prevText.current;
    prevText.current = query.filters.text;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (textChanged) timer = setTimeout(() => void request(false), 110);
    else void request(false);
    return () => {
      active = false;
      next.current = undefined;
      if (timer) clearTimeout(timer);
    };
  }, [query, loaded, quick, failed, recovered]);

  const visible = view?.query === query ? view : undefined,
    page = visible?.page;
  const searchState = page
    ? ("ready" as const)
    : visible?.error
      ? ("error" as const)
      : ("pending" as const);

  // 主窗展示层在 110ms 防抖过渡期间保留上一帧列表，彻底杜绝闪现「没有匹配的文献」。
  const displayPage = page ?? (searchState === "pending" ? lastGood.current : undefined);

  return {
    rows: page?.rows ?? noRows,
    displayRows: displayPage?.rows ?? noRows,
    total: page?.total ?? 0,
    displayTotal: displayPage?.total ?? 0,
    token: page?.token,
    searchState,
    searching: loaded && !page && !visible?.error,
    loadingMore: !!page && !!visible?.loading,
    hasMore:
      !!page &&
      !quick &&
      !visible?.loading &&
      !visible?.error &&
      page.rows.length < page.total,
    loadMore: useCallback(() => next.current?.(false), []),
    retryPage: useCallback(() => next.current?.(true), []),
    expired: visible?.error === "selection_changed",
  };
}

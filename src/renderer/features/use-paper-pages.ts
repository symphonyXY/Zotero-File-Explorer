import { useCallback, useLayoutEffect, useRef, useState } from "react";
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
  const next = useRef<(retry: boolean) => void>(undefined);
  useLayoutEffect(() => {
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
    const timer = setTimeout(() => void request(false), 120);
    return () => {
      active = false;
      next.current = undefined;
      clearTimeout(timer);
    };
  }, [query, loaded, quick, failed, recovered]);
  // 过滤条件改变的本次渲染即失效，重绘与防抖期间都不暴露上次命中。
  const visible = view?.query === query ? view : undefined,
    page = visible?.page;
  return {
    rows: page?.rows ?? noRows,
    total: page?.total ?? 0,
    token: page?.token,
    searchState: page
      ? ("ready" as const)
      : visible?.error
        ? ("error" as const)
        : ("pending" as const),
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

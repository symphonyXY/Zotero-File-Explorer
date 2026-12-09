// 窗口分页查询缓存：主窗每次 200 篇、快捷窗 100 篇，跨进程仅传输精简展示字段。
import { emptySearch, type Paper, type Search } from "../shared/models";
import {
  MAIN_PAGE_SIZE,
  QUICK_PAGE_SIZE,
  SELECTION_PAGE_SIZE,
  orderedPapers,
  wirePaper,
} from "../shared/search";

type WindowKind = "main" | "quick";
type PageRequest = { token?: number; offset?: number; limit?: number };

function bounds(request: PageRequest, max: number) {
  if (!request || typeof request !== "object" || Array.isArray(request))
    throw Error("invalid_selection");
  const { offset = 0, limit = max } = request;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit <= 0
  )
    throw Error("invalid_selection");
  return [offset, offset + Math.min(limit, max)] as const;
}

export class SearchPages {
  private sequence = 0;
  private orders = new Map<WindowKind, { token: number; rows: Paper[] }>();

  /** 索引或排序数据源变化时立即作废所有窗口的旧分页令牌。 */
  invalidate() {
    this.orders.clear();
  }

  private current(scope: WindowKind, token?: number) {
    const order = this.orders.get(scope);
    if (!order || order.token !== token) throw Error("selection_changed");
    return order;
  }

  /** 执行新查询或按分页令牌切取后续页，并剔除前端无需的大文本检索字段。 */
  page(
    scope: WindowKind,
    papers: Paper[],
    request: Partial<Search> & PageRequest,
  ) {
    const [start, end] = bounds(
      request,
      scope === "quick" ? QUICK_PAGE_SIZE : MAIN_PAGE_SIZE,
    );
    let order;
    if (request.token === undefined) {
      if (start !== 0) throw Error("selection_changed");
      const filter: Search = { ...emptySearch, ...request };
      for (const key of Object.keys(emptySearch) as (keyof Search)[]) {
        if (typeof filter[key] !== typeof emptySearch[key])
          throw Error("invalid_selection");
      }
      if (
        filter.readingStatus &&
        !["unread", "skimmed", "deep"].includes(filter.readingStatus)
      )
        throw Error("invalid_selection");
      order = { token: ++this.sequence, rows: orderedPapers(papers, filter) };
      this.orders.set(scope, order);
    } else order = this.current(scope, request.token);
    return {
      token: order.token,
      total: order.rows.length,
      rows: order.rows.slice(start, end).map(wirePaper),
    };
  }

  /** 为跨页全选（Ctrl+A）分批返回精简文献身份。 */
  selection(scope: WindowKind, request: PageRequest) {
    const order = this.current(scope, request.token);
    const [start, end] = bounds(request, SELECTION_PAGE_SIZE);
    return {
      token: order.token,
      total: order.rows.length,
      rows: order.rows
        .slice(start, end)
        .map(({ instance, library, key, primary, status }) => ({
          instance,
          library,
          key,
          primary,
          status,
        })),
    };
  }
}

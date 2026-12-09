// 只读本机回环 HTTP 客户端：直连 127.0.0.1、禁用系统代理与重定向、复用 Keep-Alive 防端口耗尽。
import http from "node:http";

export class ApiError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
  }
}

/** 校验并规范化 Zotero 本机 API 地址，只允许本机回环 HTTP /api/ 且杜绝 DNS 重绑定。 */
export function validateApiUrl(raw: string) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 256)
    throw Error("invalid_api_url");
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw Error("invalid_api_url");
  }
  if (
    u.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname.replace(/\/$/, "") !== "/api"
  )
    throw Error("invalid_api_url");
  const explicitPort = /:(\d+)(?:\/|$)/.exec(raw.trim())?.[1];
  const port = explicitPort ? Number(explicitPort) : 23119;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("invalid_api_url");
  return `http://127.0.0.1:${port}/api/`;
}

/** 校验相对 API 路径，拒绝路径穿越、绝对前缀、查询注入与反斜杠。 */
export function validateApiPath(path: string) {
  if (
    typeof path !== "string" ||
    path.startsWith("/") ||
    path.startsWith(".") ||
    /[?:#%\\]/.test(path) ||
    path.split("/").includes("..") ||
    path.includes(":")
  )
    throw Error("invalid_api_path");
}

export interface Response {
  body: Buffer;
  headers: http.IncomingHttpHeaders;
  version: number;
  status: number;
}

/** 发起一次无代理、禁重定向、带总时长硬超时保护的回环 HTTP 请求。 */
export function request(
  base: string,
  path: string,
  method = "GET",
  body?: Buffer,
  headers: Record<string, string> = {},
  timeout = 8000,
  agent?: http.Agent,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      fn();
    };
    const req = http.request(
      new URL(path, base),
      {
        method,
        headers,
        // 显式指定直连回环 Agent 或禁用默认 Agent，绝不读取系统/环境变量代理。
        agent: agent ?? false,
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) {
          res.resume();
          done(() =>
            reject(new ApiError(res.statusCode!, "unexpected_redirect")),
          );
          return;
        }
        if ((res.statusCode ?? 0) >= 400) {
          res.resume();
          done(() =>
            reject(
              new ApiError(
                res.statusCode!,
                (
                  {
                    401: "card_authorization",
                    403: method === "GET" ? "api_disabled" : "card_denied",
                    404: "not_found",
                    412: method === "GET" ? "instance_changed" : "card_conflict",
                    429: "card_rate_limit",
                    501: "unsupported_api",
                  } as Record<number, string>
                )[res.statusCode!] ?? "api_error",
              ),
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > 128 * 1024 * 1024) {
            res.destroy(new ApiError(0, "response_too_large"));
            return;
          }
          chunks.push(c);
        });
        res.on("error", (e) => done(() => reject(e)));
        res.on("end", () => {
          const version = Number(res.headers["last-modified-version"] ?? 0);
          if (!Number.isSafeInteger(version) || version < 0) {
            done(() => reject(new ApiError(0, "invalid_version")));
            return;
          }
          done(() =>
            resolve({
              body: Buffer.concat(chunks),
              headers: res.headers,
              version,
              status: res.statusCode ?? 0,
            }),
          );
        });
      },
    );
    const deadline = setTimeout(() => {
      req.destroy(new ApiError(0, "offline"));
    }, timeout);
    req.setTimeout(timeout, () => req.destroy(new ApiError(0, "offline")));
    req.on("error", (e) =>
      done(() =>
        reject(e instanceof ApiError ? e : new ApiError(0, "offline")),
      ),
    );
    req.end(body);
  });
}

/** 面向单次同步或卡片服务的 Zotero 回环客户端，内部复用 Keep-Alive 连接池。 */
export class LocalApi {
  base: string;
  serverId = "";
  agent: http.Agent;

  constructor(url: string) {
    this.base = validateApiUrl(url);
    this.agent = new http.Agent({
      keepAlive: true,
      maxSockets: 10,
      keepAliveMsecs: 15000,
    });
  }

  /** 主动关闭底层 Keep-Alive 连接池，避免进程退出前残留空闲句柄。 */
  close() {
    this.agent.destroy();
  }

  async get(path = "", params: Record<string, string | number> = {}) {
    validateApiPath(path);
    const query = new URLSearchParams(
      Object.entries(params).map(([k, v]) => [k, String(v)]),
    );
    const r = await request(
      this.base,
      path + (query.size ? "?" + query : ""),
      "GET",
      undefined,
      {
        "Zotero-API-Version": "3",
        Accept: "application/json",
        ...(this.serverId ? { "Zotero-Server-ID": this.serverId } : {}),
      },
      12000,
      this.agent,
    );
    if (this.serverId && r.headers["zotero-server-id"] !== this.serverId)
      throw new ApiError(412, "instance_changed");
    return r;
  }

  /** 探测本机 Zotero API 版本与实例标识，兼容 Zotero 返回的纯文本响应并拒绝非 Zotero HTML 服务。 */
  async probe() {
    this.serverId = "";
    const r = await this.get();
    const apiVer = r.headers["zotero-api-version"];
    if (apiVer !== undefined && String(apiVer) !== "3")
      throw new ApiError(501, "unsupported_api");
    // 真实 Zotero 7–10 的 /api/ 返回 text/plain "Nothing to see here." 且带 Zotero 响应头；仅拒绝无 Zotero 头的网页 HTML。
    const hasZoteroHeader = Boolean(
      apiVer !== undefined ||
        r.headers["zotero-server-id"] ||
        r.headers["x-zotero-version"],
    );
    const contentType = String(r.headers["content-type"] ?? "").toLowerCase();
    const text = r.body.toString("utf8").trim().toLowerCase();
    if (
      !hasZoteroHeader &&
      (contentType.includes("text/html") ||
        text.startsWith("<!doctype") ||
        text.startsWith("<html"))
    )
      throw new ApiError(501, "unsupported_api");
    this.serverId = String(r.headers["zotero-server-id"] ?? "");
    return this.serverId;
  }

  /** 分页拉取完整列表并在跨页期间强制围栏库版本一致性。 */
  async listAll(path: string, params: Record<string, string | number> = {}) {
    let start = 0,
      items: any[] = [],
      version = -1;
    for (let page = 0; page < 10000; page++) {
      const r = await this.get(path, { ...params, limit: 100, start });
      const data = JSON.parse(r.body.toString("utf8"));
      if (!Array.isArray(data)) throw Error("invalid_list");
      if (version !== -1 && version !== r.version)
        throw new ApiError(409, "library_changed_during_sync");
      version = r.version;
      items.push(...data);
      start += data.length;
      if (data.length < 100) return { items, version };
    }
    throw Error("too_many_pages");
  }

  /** 查询单条附件对应的本机 file:// 视图地址。 */
  async fileUrl(prefix: string, key: string) {
    if (
      !/^[A-Za-z0-9]{8}$/.test(key) ||
      !/^(users\/0|groups\/\d+)$/.test(prefix)
    )
      throw Error("invalid_key");
    return (await this.get(`${prefix}/items/${key}/file/view/url`)).body
      .toString("utf8")
      .trim();
  }
}

// 只读 HTTP 客户端：固定回环、无代理、拒绝重定向与实例漂移。
import http from "node:http";
export class ApiError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
  }
}
export function validateApiUrl(raw: string) {
  const u = new URL(raw);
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
  return `http://127.0.0.1:${u.port || 23119}/api/`;
}
export function validateApiPath(path: string) {
  if (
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
export function request(
  base: string,
  path: string,
  method = "GET",
  body?: Buffer,
  headers: Record<string, string> = {},
  timeout = 8000,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    // node:http 直接连接回环，不读取 HTTP_PROXY / 系统代理。
    const req = http.request(
      new URL(path, base),
      { method, headers, agent: false },
      (res) => {
        if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) {
          res.resume();
          reject(new ApiError(res.statusCode!, "unexpected_redirect"));
          return;
        }
        if ((res.statusCode ?? 0) >= 400) {
          res.resume();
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
        res.on("error", reject);
        res.on("end", () => {
          const version = Number(res.headers["last-modified-version"] ?? 0);
          if (!Number.isSafeInteger(version) || version < 0) {
            reject(new ApiError(0, "invalid_version"));
            return;
          }
          resolve({
            body: Buffer.concat(chunks),
            headers: res.headers,
            version,
            status: res.statusCode ?? 0,
          });
        });
      },
    );
    req.setTimeout(timeout, () => req.destroy(new ApiError(0, "offline")));
    req.on("error", (e) =>
      reject(e instanceof ApiError ? e : new ApiError(0, "offline")),
    );
    req.end(body);
  });
}
export class LocalApi {
  base: string;
  serverId = "";
  constructor(url: string) {
    this.base = validateApiUrl(url);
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
    );
    if (this.serverId && r.headers["zotero-server-id"] !== this.serverId)
      throw new ApiError(412, "instance_changed");
    return r;
  }
  async probe() {
    this.serverId = "";
    const r = await this.get();
    if (String(r.headers["zotero-api-version"] ?? "3") !== "3")
      throw new ApiError(501, "unsupported_api");
    this.serverId = String(r.headers["zotero-server-id"] ?? "");
    return this.serverId;
  }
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

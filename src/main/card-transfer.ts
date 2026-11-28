// 写入仅限 Zotero 10 本机授权协议及标记卡片；不写附件原件或数据库。
import { createHash } from "node:crypto";
import { LocalApi, request, ApiError, validateApiPath } from "./local-api";
export const md5 = (b: Buffer) => createHash("md5").update(b).digest("hex");
export class CardTransfer {
  key = "";
  remember = false;
  constructor(
    public api: LocalApi,
    public notice: () => void = () => {},
  ) {}
  async authorize() {
    this.notice();
    const result = JSON.parse(
      (
        await this.post(
          "local/authorize",
          Buffer.from(
            JSON.stringify({ appName: "Zotero File Explorer · Paper Cards" }),
          ),
          "application/json",
          { auth: false },
        )
      ).toString("utf8"),
    );
    if (typeof result.key !== "string" || !result.key)
      throw Error("card_authorization");
    this.key = result.key;
    this.remember = result.remember === true;
  }
  async post(
    path: string,
    data: Buffer,
    contentType: string,
    options: {
      auth?: boolean;
      expected?: number;
      method?: string;
      headers?: Record<string, string>;
      guard?: () => Promise<void>;
    } = {},
  ) {
    validateApiPath(path);
    if (!this.api.serverId || this.api.serverId.startsWith("legacy:"))
      throw Error("card_version");
    const auth = options.auth !== false;
    if (auth && !this.key) await this.authorize();
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Zotero-API-Version": "3",
      "Zotero-Server-ID": this.api.serverId,
      ...options.headers,
    };
    if (auth) {
      headers["Zotero-API-Key"] = this.key;
      if (!this.remember) this.key = "";
    }
    await options.guard?.();
    try {
      const r = await request(
        this.api.base,
        path,
        options.method ?? "POST",
        data,
        headers,
        path === "local/authorize" ? 150000 : 20000,
      );
      if (
        r.headers["zotero-server-id"] &&
        r.headers["zotero-server-id"] !== this.api.serverId
      )
        throw Error("instance_changed");
      if (r.status !== (options.expected ?? 200))
        throw Error("card_write_failed");
      return r.body;
    } catch (e) {
      if (e instanceof ApiError && e.code === 401) this.key = "";
      throw e;
    }
  }
  async upload(
    key: string,
    data: Buffer,
    previous: string,
    filename: string,
    guard: () => Promise<void>,
  ) {
    const headers: Record<string, string> = previous
      ? { "If-Match": previous }
      : { "If-None-Match": "*" };
    const form = async (
      values: Record<string, string | number>,
      expected = 200,
      before?: () => Promise<void>,
    ) =>
      this.post(
        `users/0/items/${key}/file`,
        Buffer.from(
          new URLSearchParams(
            Object.entries(values).map(([k, v]) => [k, String(v)]),
          ).toString(),
        ),
        "application/x-www-form-urlencoded",
        { headers, expected, guard: before },
      );
    const plan = JSON.parse(
      (
        await form({
          md5: md5(data),
          filename,
          filesize: data.length,
          mtime: Date.now(),
          contentType: "text/markdown",
        })
      ).toString("utf8"),
    );
    if (plan.exists === 1) return;
    const token = plan.uploadKey;
    if (
      typeof token !== "string" ||
      !/^[A-Za-z0-9]+$/.test(token) ||
      plan.url !== this.api.base + "local/uploads/" + token ||
      plan.prefix ||
      plan.suffix ||
      typeof plan.contentType !== "string"
    )
      throw Error("unexpected_upload");
    await this.post("local/uploads/" + token, data, plan.contentType, {
      auth: false,
      expected: 201,
    });
    await form({ upload: token }, 204, guard);
  }
}

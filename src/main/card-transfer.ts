// Zotero 10 本机速览卡写入授权传输：遵守 remember 标志，仅在记住授权时通过主进程 DPAPI 加密留存并支持 401 自愈与一键撤销。
import { createHash } from "node:crypto";
import { LocalApi, request, ApiError, validateApiPath } from "./local-api";

/** 计算字节缓冲区的 MD5 摘要，用于条件上传冲突校验。 */
export const md5 = (b: Buffer) => createHash("md5").update(b).digest("hex");

export class CardTransfer {
  key = "";
  remember = false;
  private cached = false;
  private saveScoped = false;

  constructor(
    public api: LocalApi,
    public notice: () => void = () => {},
    public onPersist?: (key: string | null) => void,
  ) {}

  /** 返回当前是否持有有效的 Zotero 10 写入授权密钥。 */
  hasKey(): boolean {
    return !!this.key;
  }

  /** 注入主进程通过系统 DPAPI 解密恢复的已记住授权密钥。 */
  seedRememberedKey(key: string) {
    if (!key) return;
    this.key = key;
    this.remember = true;
    this.cached = true;
  }

  /** 立即清空内存及磁盘中的 Zotero 10 写入授权密钥（用户主动撤销或实例切换时调用）。 */
  revoke() {
    this.key = "";
    this.remember = false;
    this.cached = false;
    this.onPersist?.(null);
  }

  /** 包裹单次保存的多步写入：若 Zotero 返回 remember=false，本次保存内只弹窗 1 次并在结束后立即销毁。 */
  async withSaveScope<T>(fn: () => Promise<T>): Promise<T> {
    this.saveScoped = true;
    try {
      return await fn();
    } finally {
      this.saveScoped = false;
      if (!this.remember) this.key = "";
    }
  }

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
    this.cached = false;
    if (this.remember) this.onPersist?.(this.key);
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
      retried?: boolean;
    } = {},
  ): Promise<Buffer> {
    validateApiPath(path);
    if (!this.api.serverId || this.api.serverId.startsWith("legacy:"))
      throw Error("card_version");
    const auth = options.auth !== false;
    if (auth && !this.key) await this.authorize();
    const usedCached = auth && this.cached;
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Zotero-API-Version": "3",
      "Zotero-Server-ID": this.api.serverId,
      ...options.headers,
    };
    if (auth) {
      headers["Zotero-API-Key"] = this.key;
      if (!this.remember && !this.saveScoped) this.key = "";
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
        this.api.agent,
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
      if (e instanceof ApiError && e.code === 401) {
        this.key = "";
        this.remember = false;
        this.cached = false;
        this.onPersist?.(null);
        // 若跨会话恢复的加密密钥已被 Zotero 失效，自动清除旧密钥并静默重试一次重新授权。
        if (usedCached && !options.retried) {
          return this.post(path, data, contentType, {
            ...options,
            retried: true,
          });
        }
      }
      throw e;
    }
  }

  /** 执行 Zotero 三步条件文件上传，强校验上传目标必须严格匹配当前回环实例。 */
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

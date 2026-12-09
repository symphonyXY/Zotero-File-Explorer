// Zotero 10 个人库速览卡写入服务：候选复核、MD5/版本双重围栏、单次授权作用域与回读确认。
import { randomInt } from "node:crypto";
import { LocalApi, ApiError } from "./local-api";
import { CardTransfer, md5 } from "./card-transfer";
import { localFilePath, readBounded } from "./paths";
import {
  parseRecord,
  type Identity,
  type Draft,
  type RecordItem,
} from "../shared/models";
import {
  isCard,
  mayHaveMarker,
  hasMarker,
  CARD_FILENAME,
  CARD_TAG,
} from "../shared/cards";

/** 为新建速览卡生成符合 Zotero 8 位 Base32 字符集的附件 Key。 */
export const newDraft = (text: string): Draft => ({
  attachment: Array.from(
    { length: 8 },
    () => "23456789ABCDEFGHIJKLMNPQRSTUVWXYZ"[randomInt(32)],
  ).join(""),
  baseMd5: "",
  text,
  creating: true,
  confirmedKeys: [],
});

export class PaperCards {
  transfer: CardTransfer;

  constructor(
    public api: LocalApi,
    notice: () => void,
    onPersist?: (key: string | null) => void,
  ) {
    this.transfer = new CardTransfer(api, notice, onPersist);
  }

  /** 获取附件对应的本机绝对文件路径。 */
  async file(key: string) {
    const u = await this.api.fileUrl("users/0", key);
    if (!u || u === "false") throw Error("card_download");
    return localFilePath(u);
  }

  /** 读取父文献下所有合法速览卡子附件及其库版本号。 */
  async children(target: Identity) {
    const { items, version } = await this.api.listAll(
      `users/0/items/${target.key}/children`,
    );
    const cards: RecordItem[] = [];
    for (const raw of items) {
      const r = parseRecord(raw);
      if (r.parent !== target.key || raw.data?.deleted) continue;
      if (!isCard(r) && mayHaveMarker(r)) {
        try {
          r.cardMarker = hasMarker(
            (await readBounded(await this.file(r.key), 8192)).toString("utf8"),
          );
        } catch (e: any) {
          if (e.message === "preview_too_large") {
            const fs = await import("node:fs/promises");
            const f = await fs.open(await this.file(r.key), "r");
            try {
              const b = Buffer.alloc(8192);
              const n = await f.read(b, 0, b.length, 0);
              r.cardMarker = hasMarker(
                b.subarray(0, n.bytesRead).toString("utf8"),
              );
            } finally {
              await f.close();
            }
          } else throw Error("card_download");
        }
      }
      if (isCard(r)) cards.push(r);
    }
    return { cards, version };
  }

  /** 校验父条目合法性并返回该文献下全部速览卡候选。 */
  async candidates(target: Identity) {
    if (target.library !== "user:0") throw Error("card_personal");
    if (
      !target.instance ||
      target.instance.startsWith("legacy:") ||
      target.instance !== this.api.serverId
    )
      throw Error("card_version");
    if (!/^[A-Z0-9]{8}$/.test(target.key)) throw Error("card_parent");
    const raw = JSON.parse(
      (await this.api.get("users/0/items/" + target.key)).body.toString("utf8"),
    );
    const d = raw.data;
    if (
      !d ||
      d.key !== target.key ||
      d.deleted ||
      ["attachment", "note", "annotation"].includes(d.itemType)
    )
      throw Error("card_parent");
    return (await this.children(target)).cards;
  }

  /** 限量读取 Zotero 速览卡原始字节（上限 4 MiB）。 */
  async bytes(key: string) {
    try {
      return await readBounded(await this.file(key), 4 * 1024 * 1024);
    } catch (e: any) {
      if (e.message === "preview_too_large") throw e;
      throw Error("card_download");
    }
  }

  /** 读取指定速览卡附件并附带当前 MD5 基准。 */
  async read(target: Identity, key: string): Promise<Draft> {
    if (!(await this.candidates(target)).some((c) => c.key === key))
      throw Error("card_changed");
    const body = await this.bytes(key);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      throw Error("card_encoding");
    }
    return {
      attachment: key,
      baseMd5: md5(body),
      text,
      creating: false,
      confirmedKeys: [],
    };
  }

  /** 在单次保存授权作用域内完成创建/更新、条件上传与回读核验，防止覆盖并发编辑。 */
  async save(target: Identity, draft: Draft) {
    if (
      typeof draft.text !== "string" ||
      Buffer.byteLength(draft.text) > 4 * 1024 * 1024 ||
      !/^[A-Z0-9]{8}$/.test(draft.attachment)
    )
      throw Error("invalid_draft");
    return this.transfer.withSaveScope(async () => {
      const key = draft.attachment,
        candidates = await this.candidates(target);
      const confirmed = [...draft.confirmedKeys].sort().join(",");
      if (
        candidates.length > 1 &&
        candidates
          .map((c) => c.key)
          .sort()
          .join(",") !== confirmed
      )
        throw Error("card_multiple");
      if (draft.creating && candidates.some((c) => c.key !== key))
        throw Error("card_changed");
      if (!candidates.some((c) => c.key === key)) {
        if (!draft.creating) throw Error("card_changed");
        const { cards, version } = await this.children(target);
        if (cards.length) throw Error("card_changed");
        const data = {
          key,
          version: 0,
          itemType: "attachment",
          parentItem: target.key,
          linkMode: "imported_file",
          filename: CARD_FILENAME,
          title: "Paper Card",
          contentType: "text/markdown",
          tags: [{ tag: CARD_TAG }],
        };
        const result = JSON.parse(
          (
            await this.transfer.post(
              "users/0/items",
              Buffer.from(JSON.stringify([data])),
              "application/json",
              { headers: { "If-Unmodified-Since-Version": String(version) } },
            )
          ).toString("utf8"),
        );
        if (
          Object.keys(result.failed ?? {}).length ||
          !(await this.candidates(target)).some((c) => c.key === key)
        )
          throw Error("card_changed");
      }
      const currentBytes = async () => {
        try {
          return await this.bytes(key);
        } catch (e: any) {
          if (draft.creating && e.message === "card_download") return null;
          throw e;
        }
      };
      const guard = async () => {
        const live = await this.candidates(target);
        const record = live.find((c) => c.key === key);
        if (!record || (draft.creating && live.length !== 1))
          throw Error("card_changed");
        if (
          live.length > 1 &&
          live
            .map((c) => c.key)
            .sort()
            .join(",") !== confirmed
        )
          throw Error("card_multiple");
        const current = await currentBytes();
        if (current && md5(current) !== draft.baseMd5)
          throw new ApiError(412, "card_conflict");
        return record;
      };
      const payload = Buffer.from(draft.text),
        before = await currentBytes();
      if (!before?.equals(payload)) {
        const record = await guard();
        if (record.cardMarker) {
          const original = JSON.parse(
            (await this.api.get("users/0/items/" + key)).body.toString("utf8"),
          ).data;
          if (original.version !== record.version) throw Error("card_conflict");
          await this.transfer.post(
            "users/0/items/" + key,
            Buffer.from(
              JSON.stringify({
                tags: [...(original.tags ?? []), { tag: CARD_TAG }],
              }),
            ),
            "application/json",
            {
              method: "PATCH",
              expected: 204,
              headers: { "If-Unmodified-Since-Version": String(record.version) },
              guard: async () => {
                await guard();
              },
            },
          );
        }
        await this.transfer.upload(
          key,
          payload,
          draft.baseMd5,
          record.filename,
          async () => {
            if ((await guard()).filename !== record.filename)
              throw Error("card_changed");
          },
        );
      }
      const saved = await this.read(target, key);
      if (saved.text !== draft.text) throw Error("card_conflict");
      saved.confirmedKeys = draft.confirmedKeys;
      return saved;
    });
  }

  /** 将 Zotero 10 个人库中指定速览卡 MD 附件移入回收站（严格校验速览卡身份与父文献，绝不触碰原件）。 */
  async trash(target: Identity, key: string) {
    if (!/^[A-Z0-9]{8}$/.test(key)) throw Error("card_changed");
    return this.transfer.withSaveScope(async () => {
      const live = await this.candidates(target);
      const record = live.find((c) => c.key === key);
      if (!record) throw Error("card_changed");
      const original = JSON.parse(
        (await this.api.get("users/0/items/" + key)).body.toString("utf8"),
      ).data;
      if (
        !original ||
        original.key !== key ||
        original.deleted ||
        original.itemType !== "attachment" ||
        original.parentItem !== target.key
      )
        throw Error("card_changed");
      if (original.version !== record.version) throw Error("card_conflict");
      await this.transfer.post(
        "users/0/items/" + key,
        Buffer.from(JSON.stringify({ deleted: 1 })),
        "application/json",
        {
          method: "PATCH",
          expected: 204,
          headers: { "If-Unmodified-Since-Version": String(record.version) },
          guard: async () => {
            const check = await this.candidates(target);
            if (!check.some((c) => c.key === key)) throw Error("card_changed");
          },
        },
      );
      return { key };
    });
  }
}

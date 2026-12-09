// 渲染进程允许调用的白名单 IPC 命令集合（已移除无调用者的废弃通道）。
import type { Feedback } from "./models";

export const commands = [
  "boot",
  "search",
  "search-selection",
  "sync",
  "rebuild",
  "settings",
  "detect",
  "probe",
  "star",
  "override",
  "preview",
  "card-open",
  "card-close",
  "card-read",
  "card-peek",
  "card-quick-save",
  "card-delete",
  "card-export",
  "card-auth-status",
  "card-auth-revoke",
  "draft",
  "draft-flushed",
  "card-save",
  "text-copy",
  "file-action",
  "pick-directory",
  "pick-file",
  "window",
  "quick",
  "open-main-card",
  "pin",
] as const;

export type Command = (typeof commands)[number];

export interface Bridge {
  call<T = any>(command: Command, payload?: any): Promise<T>;
  drag(payload: any): void;
  onEvent(callback: (event: { type: string; data: any }) => void): () => void;
}

declare global {
  interface Window {
    zfe: Bridge;
  }
}

export interface Result<T = any> {
  ok: boolean;
  value?: T;
  error?: string;
}

export type { Feedback };

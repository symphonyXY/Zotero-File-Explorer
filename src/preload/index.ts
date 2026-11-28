// 页面只能使用白名单动作，不能取得 ipcRenderer 或 Node。
import { contextBridge, ipcRenderer } from "electron";
import { commands, type Command } from "../shared/bridge";
contextBridge.exposeInMainWorld("zfe", {
  call: async (command: Command, payload?: unknown) => {
    if (!commands.includes(command)) throw Error("invalid_command");
    const r = await ipcRenderer.invoke("zfe:call", command, payload);
    if (!r.ok) throw Error(r.error);
    return r.value;
  },
  drag: (payload: unknown) => ipcRenderer.send("zfe:drag", payload),
  onEvent: (callback: (event: unknown) => void) => {
    const listener = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on("zfe:event", listener);
    return () => ipcRenderer.removeListener("zfe:event", listener);
  },
});

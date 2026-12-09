// Windows CF_HDROP + Preferred DropEffect=Copy：绝对路径调用系统 PowerShell，复用按需 STA 进程提速复制。
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";

const SYSTEM_POWERSHELL = path.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

export const clipboardScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$encoded = [Console]::In.ReadToEnd()
$paths = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)))
$files = New-Object System.Collections.Specialized.StringCollection
foreach ($p in $paths) { [void]$files.Add([string]$p) }
$data = New-Object System.Windows.Forms.DataObject
$data.SetFileDropList($files)
$stream = New-Object System.IO.MemoryStream
$stream.Write([byte[]](1,0,0,0),0,4)
$stream.Position = 0
$data.SetData('Preferred DropEffect',$stream)
[Windows.Forms.Clipboard]::SetDataObject($data,$true,10,100)
for ($attempt=0; $attempt -lt 6; $attempt++) {
  try {
    $published = [Windows.Forms.Clipboard]::GetDataObject()
    [string[]]$actual = $published.GetData([Windows.Forms.DataFormats]::FileDrop,$false)
    $effect = $published.GetData('Preferred DropEffect',$false)
    $pathsMatch = $actual.Length -eq $files.Count
    for ($i=0; $pathsMatch -and $i -lt $files.Count; $i++) {
      $pathsMatch = [string]::Equals($actual[$i],$files[$i],[StringComparison]::OrdinalIgnoreCase)
    }
    if ($pathsMatch -and $effect -is [IO.MemoryStream] -and $effect.Length -ge 4 -and
        [BitConverter]::ToUInt32($effect.ToArray(),0) -eq 1) { exit 0 }
  } catch { }
  if ($attempt -lt 5) { Start-Sleep -Milliseconds 80 }
}
throw 'Clipboard verification failed'
`;

// 常驻按需 STA 循环脚本：逐行读取 base64 JSON 路径、写入并回读核验，空闲超时由主进程自动回收。
const persistentClipboardScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [Text.Encoding]::UTF8
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line) { continue }
  try {
    $paths = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)))
    $files = New-Object System.Collections.Specialized.StringCollection
    foreach ($p in $paths) { [void]$files.Add([string]$p) }
    $data = New-Object System.Windows.Forms.DataObject
    $data.SetFileDropList($files)
    $stream = New-Object System.IO.MemoryStream
    $stream.Write([byte[]](1,0,0,0),0,4)
    $stream.Position = 0
    $data.SetData('Preferred DropEffect',$stream)
    [Windows.Forms.Clipboard]::SetDataObject($data,$true,10,100)
    $ok = $false
    for ($attempt=0; $attempt -lt 6; $attempt++) {
      try {
        $published = [Windows.Forms.Clipboard]::GetDataObject()
        [string[]]$actual = $published.GetData([Windows.Forms.DataFormats]::FileDrop,$false)
        $effect = $published.GetData('Preferred DropEffect',$false)
        $pathsMatch = $actual.Length -eq $files.Count
        for ($i=0; $pathsMatch -and $i -lt $files.Count; $i++) {
          $pathsMatch = [string]::Equals($actual[$i],$files[$i],[StringComparison]::OrdinalIgnoreCase)
        }
        if ($pathsMatch -and $effect -is [IO.MemoryStream] -and $effect.Length -ge 4 -and
            [BitConverter]::ToUInt32($effect.ToArray(),0) -eq 1) {
          $ok = $true
          break
        }
      } catch { }
      if ($attempt -lt 5) { Start-Sleep -Milliseconds 80 }
    }
    if ($ok) { [Console]::Out.WriteLine('OK') } else { [Console]::Out.WriteLine('ERR') }
  } catch {
    [Console]::Out.WriteLine('ERR')
  }
  [Console]::Out.Flush()
}
`;

let helper: ChildProcess | null = null;
let idleTimer: NodeJS.Timeout | undefined;
let buffer = "";
let inflight:
  | {
      resolve: (ok: boolean) => void;
      reject: (err: Error) => void;
      timer: NodeJS.Timeout;
    }
  | undefined;

/** 关闭复用的 STA 剪贴板子进程，供程序退出或超时回收调用。 */
export function closeClipboardHelper() {
  clearTimeout(idleTimer);
  idleTimer = undefined;
  const proc = helper;
  helper = null;
  buffer = "";
  if (inflight) {
    clearTimeout(inflight.timer);
    inflight.reject(Error("clipboard_failed"));
    inflight = undefined;
  }
  if (proc && !proc.killed) {
    try {
      proc.stdin?.end();
      proc.kill();
    } catch {}
  }
}

function scheduleIdleShutdown() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => closeClipboardHelper(), 45000);
  idleTimer.unref();
}

function ensureHelper(): ChildProcess {
  if (helper && !helper.killed && helper.exitCode === null) return helper;
  buffer = "";
  const child = spawn(
    SYSTEM_POWERSHELL,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-EncodedCommand",
      Buffer.from(persistentClipboardScript, "utf16le").toString("base64"),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  child.stderr?.resume();
  child.stdin?.on("error", () => {});
  child.stdout?.on("data", (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    let nl = buffer.indexOf("\n");
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (inflight && (line === "OK" || line === "ERR")) {
        const pending = inflight;
        inflight = undefined;
        clearTimeout(pending.timer);
        pending.resolve(line === "OK");
      }
      nl = buffer.indexOf("\n");
    }
  });
  const onStop = () => {
    if (helper === child) helper = null;
    if (inflight) {
      const pending = inflight;
      inflight = undefined;
      clearTimeout(pending.timer);
      pending.reject(Error("clipboard_failed"));
    }
  };
  child.on("error", onStop);
  child.on("exit", onStop);
  helper = child;
  return child;
}

/** 将已核验的真实文件路径批量写入 Windows CF_HDROP 并附 Copy 标志，完成回读确认后返回数量。 */
export function copyFiles(paths: string[]) {
  if (!paths.length) throw Error("no_available_files");
  return new Promise<number>((resolve, reject) => {
    const proc = ensureHelper();
    clearTimeout(idleTimer);
    const payload = Buffer.from(JSON.stringify(paths)).toString("base64");
    const timer = setTimeout(() => {
      closeClipboardHelper();
      reject(Error("clipboard_timeout"));
    }, 15000);
    inflight = {
      timer,
      resolve: (ok) => {
        scheduleIdleShutdown();
        ok ? resolve(paths.length) : reject(Error("clipboard_failed"));
      },
      reject: (err) => {
        reject(err);
      },
    };
    try {
      proc.stdin!.write(payload + "\n");
    } catch {
      closeClipboardHelper();
      reject(Error("clipboard_failed"));
    }
  });
}

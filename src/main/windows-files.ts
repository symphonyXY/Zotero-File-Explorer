// Windows CF_HDROP + Preferred DropEffect=Copy；路径经 stdin 传入，绝不拼接命令。
import { spawn } from "node:child_process";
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
$actual = [Windows.Forms.Clipboard]::GetFileDropList()
if ($actual.Count -ne $files.Count) { throw 'Clipboard verification failed' }
for ($i=0;$i -lt $files.Count;$i++) { if ($actual[$i] -ne $files[$i]) { throw 'Clipboard mismatch' } }
`;
export function copyFiles(paths: string[]) {
  if (!paths.length) throw Error("no_available_files");
  return new Promise<number>((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-EncodedCommand",
        Buffer.from(clipboardScript, "utf16le").toString("base64"),
      ],
      { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] },
    );
    let error = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("clipboard_timeout"));
    }, 15000);
    child.stderr.on("data", (c) => {
      error += c.toString();
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve(paths.length) : reject(Error("clipboard_failed"));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(Buffer.from(JSON.stringify(paths)).toString("base64"));
  });
}

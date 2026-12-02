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
# Read both formats from one data object. Other clipboard listeners can briefly
# hold it after publication. Retry readback only, never overwrite a later copy.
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
  } catch {
    # Clipboard busy. A later read still has to match every path and Copy.
  }
  if ($attempt -lt 5) { Start-Sleep -Milliseconds 80 }
}
throw 'Clipboard verification failed'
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
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("clipboard_timeout"));
    }, 15000);
    child.stderr.resume();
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

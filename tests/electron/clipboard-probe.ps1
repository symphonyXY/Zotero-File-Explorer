# Keep the original managed clipboard formats in memory for this test session.
# Never send clipboard text or paths outside the synthetic directory to Node.
param([Parameter(Mandatory=$true)][string]$Fixture)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = [IO.Path]::GetFullPath($Fixture).TrimEnd('\') + '\'
$saved = [Windows.Forms.DataObject]::new()
$source = [Windows.Forms.Clipboard]::GetDataObject()
if ($source) {
  foreach ($format in $source.GetFormats($false)) {
    $value = $source.GetData($format, $false)
    if ($null -eq $value) { throw "Clipboard format could not be retained" }
    $saved.SetData($format, $false, $value)
  }
}
[Console]::WriteLine("ready")
while ($null -ne ($command = [Console]::ReadLine())) {
  $items = @([Windows.Forms.Clipboard]::GetFileDropList() | ForEach-Object {
    if ($_.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { $_ }
    else { "<external>" }
  })
  if ($command -eq "restore") {
    if ($items.Count -and $items -notcontains "<external>") {
      if ($source) { [Windows.Forms.Clipboard]::SetDataObject($saved, $true, 10, 100) }
      else { [Windows.Forms.Clipboard]::Clear() }
    }
    break
  }
  if ($command -ne "read") { throw "Unknown probe command" }
  $stream = [Windows.Forms.Clipboard]::GetData("Preferred DropEffect")
  $effect = if ($stream -is [IO.MemoryStream] -and $stream.Length -ge 4) {
    [BitConverter]::ToUInt32($stream.ToArray(), 0)
  } else { 0 }
  [Console]::WriteLine((ConvertTo-Json -Compress -InputObject @{ paths=$items; effect=$effect }))
}

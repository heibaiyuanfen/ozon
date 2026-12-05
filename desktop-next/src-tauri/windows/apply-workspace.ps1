param(
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$AppLocal
)
$ErrorActionPreference = 'Stop'
[AppContext]::SetSwitch('Switch.System.IO.UseLegacyPathHandling',$false)
[AppContext]::SetSwitch('Switch.System.IO.BlockLongPaths',$false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tag = [guid]::NewGuid().ToString('N')
$install = [IO.Path]::GetFullPath($InstallDir)
$local = [IO.Path]::GetFullPath($AppLocal)
$stages = @()
$changes = @()
function ChildPath([string]$parent,[string]$name) {
  $prefix = [IO.Path]::GetFullPath($parent).TrimEnd('\') + '\'
  $path = [IO.Path]::GetFullPath([IO.Path]::Combine($prefix,$name))
  if (!$path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) {throw 'Unexpected workspace path'}
  return $path
}
function LongPath([string]$path) {
  if ($path.StartsWith('\\')) {return '\\?\UNC\'+$path.Substring(2)}
  return '\\?\'+$path
}
function NoLink([string]$path) {
  while ($path) {
    if ((Test-Path -LiteralPath $path) -and ((Get-Item -Force -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw "Linked path: $path"}
    $path = [IO.Path]::GetDirectoryName($path)
  }
}
try {
  NoLink $install
  NoLink $local
  $profile = ChildPath $local 'EBWebView\Default'
  $targets = [ordered]@{'data-next'=(ChildPath $install 'data-next');'exports'=(ChildPath $install 'exports');'web-local'=(ChildPath $profile 'Local Storage')}
  $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
  try {
    foreach ($group in $targets.Keys) {
      $target=$targets[$group]
      NoLink $target
      $stage=$target+'.incoming-'+$tag
      $stages += $stage
      [void][IO.Directory]::CreateDirectory($stage)
      foreach ($entry in $zip.Entries) {
        if (!$entry.FullName.StartsWith($group+'/',[StringComparison]::Ordinal)) {continue}
        $relative=$entry.FullName.Substring($group.Length+1)
        if (!$relative -or !$entry.Name) {continue}
        $file=ChildPath $stage $relative
        [void][IO.Directory]::CreateDirectory((LongPath ([IO.Path]::GetDirectoryName($file))))
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(LongPath $file),$false)
      }
    }
  } finally {$zip.Dispose()}
  $shops=Get-Content -LiteralPath (ChildPath $stages[0] 'shops.json') -Encoding UTF8 -Raw | ConvertFrom-Json
  if (!$shops.shops.Count) {throw 'Missing shop list'}
  foreach ($shop in $shops.shops) {
    if (!(Test-Path -LiteralPath (ChildPath $stages[0] $shop.database_file) -PathType Leaf)) {throw 'Missing shop database'}
  }
  if (!(Test-Path -LiteralPath (ChildPath $stages[2] 'leveldb\CURRENT'))) {throw 'Missing frontend settings'}
  $index=0
  foreach ($target in $targets.Values) {
    $backup=$target+'.before-'+$tag
    $exists=[IO.Directory]::Exists($target)
    if ($exists) {[IO.Directory]::Move($target,$backup)}
    $changes += [pscustomobject]@{target=$target;backup=$backup;exists=$exists;stage=$stages[$index]}
    [IO.Directory]::Move($stages[$index],$target)
    $index++
  }
  # The installed edition previously used this fallback when no adjacent store existed.
  $fallback=ChildPath $local 'data-next'
  if ($fallback -ne $targets['data-next'] -and (Test-Path -LiteralPath (ChildPath $fallback 'shops.json') -PathType Leaf)) {
    NoLink $fallback
    [IO.Directory]::Move($fallback,$fallback+'.before-'+$tag)
  }
} catch {
  for ($i=$changes.Count-1;$i -ge 0;$i--) {
    $change=$changes[$i]
    if ([IO.Directory]::Exists($change.target)){[IO.Directory]::Move($change.target,$change.stage)}
    if ($change.exists){[IO.Directory]::Move($change.backup,$change.target)}
  }
  throw
} finally {
  foreach ($stage in $stages){
    if ([IO.Directory]::Exists($stage) -and $stage.EndsWith('.incoming-'+$tag)) {[IO.Directory]::Delete((LongPath $stage),$true)}
  }
}

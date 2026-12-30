#requires -Version 7.4
param([Parameter(Mandatory)][ValidateSet('Publish','Verify','Restore')][string]$Action)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$data=Join-Path $root 'data-next'
$cloud=Join-Path $root 'cloud-data/shared'
$keyPath=Join-Path $env:LOCALAPPDATA 'OzonERP/shared.key'
$manifest=Join-Path $cloud 'manifest.json'
$work=Join-Path $env:LOCALAPPDATA ("OzonERP/work-"+[guid]::NewGuid())
$zip=Join-Path $work 'data.zip'
function CheckClosed {
    if(Get-Process ozon-analytics-next -ErrorAction SilentlyContinue){throw '请先关闭 ERP'}
}
function GetFiles {
    Get-ChildItem $data -File | Where-Object { $_.Extension -in '.db','.sqlite' -or $_.Name -in 'shops.json','database-generation.json','inventory-alerts.json','ogr-products.json' }
    foreach($folder in 'shops','wb','wb-v2','mercadolibre'){
        $path=Join-Path $data $folder
        if(Test-Path $path){
            Get-ChildItem $path -Recurse -File | Where-Object Extension -In '.db','.sqlite','.sqlite3','.json'
        }
    }
}
if($Action -ne 'Verify'){CheckClosed}
if(!(Test-Path $keyPath)){
    if($Action -ne 'Publish' -or (Test-Path $manifest)){throw '缺少共享密钥 shared.key'}
    New-Item -ItemType Directory -Force (Split-Path $keyPath) | Out-Null
    [IO.File]::WriteAllBytes($keyPath,[Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
}
$key=[IO.File]::ReadAllBytes($keyPath)
$aes=[Security.Cryptography.AesGcm]::new($key,16)
New-Item -ItemType Directory -Path $work | Out-Null
try {
    if($Action -eq 'Publish'){
        $files=@(GetFiles)
        if(!(Test-Path "$data/shops.json") -or !$files.Count){throw '缺少店铺数据'}
        $archive=[IO.Compression.ZipFile]::Open($zip,'Create')
        try {
            foreach($file in $files){
                if((Test-Path ($file.FullName+'-wal')) -and (Get-Item ($file.FullName+'-wal')).Length){throw '存在未合并的 WAL，请先完成数据库写入'}
                $relative=[IO.Path]::GetRelativePath($data,$file.FullName).Replace('\','/')
                [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$relative,'Optimal') | Out-Null
            }
        } finally {$archive.Dispose()}
        CheckClosed
        $meta=@{version=1;id=[guid]::NewGuid().ToString();created=[datetime]::UtcNow.ToString('o');count=$files.Count;parts=[int][math]::Ceiling((Get-Item $zip).Length/32MB)}
        $header=$meta | ConvertTo-Json -Compress
        $stream=[IO.File]::OpenRead($zip)
        try {
            for($i=0;$i -lt $meta.parts;$i++){
                $plain=[byte[]]::new([math]::Min(32MB,$stream.Length-$stream.Position))
                $stream.ReadExactly($plain)
                $cipher=[byte[]]::new($plain.Length)
                $nonce=[Security.Cryptography.RandomNumberGenerator]::GetBytes(12)
                $tag=[byte[]]::new(16)
                $aes.Encrypt($nonce,$plain,$cipher,$tag,[Text.Encoding]::UTF8.GetBytes("$header/$i"))
                $part=[IO.File]::Create((Join-Path $work "part-$i.ozondb"))
                try {$part.Write($nonce);$part.Write($tag);$part.Write($cipher)} finally {$part.Dispose()}
            }
        } finally {$stream.Dispose()}
        New-Item -ItemType Directory -Force $cloud | Out-Null
        Get-ChildItem $work -Filter 'part-*.ozondb' | Copy-Item -Destination $cloud -Force
        [IO.File]::WriteAllText($manifest,$header)
        Get-ChildItem $cloud -Filter 'part-*.ozondb' | Where-Object {$_.BaseName -match '^part-(\d+)$' -and [int]$Matches[1] -ge $meta.parts} | Remove-Item
    }
    $header=[IO.File]::ReadAllText($manifest)
    $meta=$header | ConvertFrom-Json
    if($meta.version -ne 1 -or $meta.parts -lt 1){throw '快照格式错误'}
    $verified=Join-Path $work 'verified.zip'
    $stream=[IO.File]::Create($verified)
    try {
        for($i=0;$i -lt $meta.parts;$i++){
            $bytes=[IO.File]::ReadAllBytes((Join-Path $cloud "part-$i.ozondb"))
            $plain=[byte[]]::new($bytes.Length-28)
            $cipher=[byte[]]::new($plain.Length)
            [Array]::Copy($bytes,28,$cipher,0,$cipher.Length)
            $aes.Decrypt($bytes[0..11],$cipher,$bytes[12..27],$plain,[Text.Encoding]::UTF8.GetBytes("$header/$i"))
            $stream.Write($plain)
        }
    } finally {$stream.Dispose()}
    $stage=Join-Path $work 'verified'
    [IO.Compression.ZipFile]::ExtractToDirectory($verified,$stage)
    $restored=@(Get-ChildItem $stage -File -Recurse)
    if($restored.Count -ne $meta.count){throw '文件数量不一致'}
    if($Action -eq 'Publish'){
        foreach($file in $restored){
            $original=Join-Path $data ([IO.Path]::GetRelativePath($stage,$file.FullName))
            if((Get-FileHash $file.FullName).Hash -ne (Get-FileHash $original).Hash){throw '源文件已变化'}
        }
    }
    if($Action -eq 'Restore'){
        CheckClosed
        $backup=Join-Path $env:LOCALAPPDATA ("OzonERP/backups/shared-"+[guid]::NewGuid())
        New-Item -ItemType Directory -Force $backup | Out-Null
        foreach($file in @(GetFiles)){
            $dest=Join-Path $backup ([IO.Path]::GetRelativePath($data,$file.FullName))
            New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $dest
        }
        Write-Host "原数据备份：$backup"
        foreach($file in $restored){
            $dest=Join-Path $data ([IO.Path]::GetRelativePath($stage,$file.FullName))
            New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
        }
    }
    Write-Host "验证通过：$($meta.count) 个文件，$($meta.parts) 个分卷"
} finally {
    $aes.Dispose()
    Remove-Item -LiteralPath $work -Recurse -Force
}


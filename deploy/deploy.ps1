<#
  Ленивый тренер — выкладка в Yandex Cloud: Cloud Function (файлы приложения + вход и регистрация + синхронизация)
  + API Gateway (HTTPS-адрес) + serverless YDB (данные) + служебный аккаунт функции с ролью ydb.editor на эту базу
  + таймер напоминаний.
  Использование (PowerShell, из папки проекта):
    .\deploy\deploy.ps1 -Profile <профиль yc> -FolderId <id каталога>
  Необязательно:
    -Signup invite|open|off   регистрация: по приглашениям (по умолчанию), открытая, только партнёр в существующую пару
    -Contact '<текст>'        контакт владельца сервера на странице «Как хранятся данные»
    -SpaceMb 20               сколько места даётся одной паре (МБ)
  Первый аккаунт на пустом сервере регистрируется без приглашения — сразу после выкладки откройте адрес и создайте свой.
  Старый общий вход (версия до регистрации: LC_LOGIN + пароль) переносится из текущей версии функции сам;
  задать его заново можно параметрами -Login и -Password. Пароли нигде не сохраняются: в облако уходит только хеш.
#>
param(
  [Parameter(Mandatory = $true)][string]$Profile,
  [Parameter(Mandatory = $true)][string]$FolderId,
  [ValidateSet('invite', 'open', 'off')][string]$Signup = 'invite',
  [string]$Contact = '',
  [int]$SpaceMb = 20,
  [string]$Login = '',
  [string]$Password = '',
  [string]$Name = 'lazycoach',
  [string]$DbName = 'lazycoach-db',
  [string]$SaName = 'lazycoach-runtime'
)
$ErrorActionPreference = 'Stop'
$yc = Join-Path $env:USERPROFILE 'yandex-cloud\bin\yc.exe'
if (-not (Test-Path $yc)) { $yc = 'yc' }
$root = Split-Path -Parent $PSScriptRoot
$common = @('--profile', $Profile, '--folder-id', $FolderId)

function Invoke-Yc {
  param([string[]]$YcArgs)
  $errFile = Join-Path $env:TEMP 'lazycoach-yc-err.txt'
  # yc пишет служебные строки («You are going to be authenticated…») в stderr — в PowerShell 5.1 при 'Stop' это обрывало бы скрипт
  $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & $yc @YcArgs @common --format json 2> $errFile } finally { $ErrorActionPreference = $prev }
  if ($LASTEXITCODE -ne 0) { throw "yc $($YcArgs -join ' '): $(Get-Content -Raw $errFile)" }
  $txt = ($out | Out-String).Trim()
  if ($txt) { return ($txt | ConvertFrom-Json) }
}
function Get-Hex([byte[]]$b) { -join ($b | ForEach-Object { $_.ToString('x2') }) }
function New-RandomHex([int]$n) { $b = New-Object byte[] $n; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Get-Hex $b }

# 1. Сборка: файлы приложения в site/ + код функции
$build = Join-Path $env:TEMP 'lazycoach-build'
if (Test-Path $build) { Remove-Item -Recurse -Force $build -Confirm:$false }
New-Item -ItemType Directory -Force (Join-Path $build 'site') | Out-Null
foreach ($item in @('index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons')) { Copy-Item -Recurse (Join-Path $root $item) (Join-Path $build 'site') }
# код функции; зависимости (ydb-sdk, web-push) облако ставит само по package.json
Get-ChildItem (Join-Path $PSScriptRoot 'function') -File | Where-Object { $_.Extension -in '.js', '.json' } | ForEach-Object { Copy-Item $_.FullName $build }
$zip = Join-Path $env:TEMP 'lazycoach-build.zip'
if (Test-Path $zip) { Remove-Item -Force $zip -Confirm:$false }
# Не Compress-Archive: в PowerShell 5.1 он пишет пути с «\», и в облаке (Linux) папка site/ не появляется
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$base = (Get-Item $build).FullName.TrimEnd('\')
$zs = [System.IO.File]::Open($zip, 'Create')
$za = New-Object System.IO.Compression.ZipArchive($zs, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  Get-ChildItem -Recurse -File $base | ForEach-Object {
    $rel = $_.FullName.Substring($base.Length + 1).Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $_.FullName, $rel)
  }
} finally { $za.Dispose(); $zs.Dispose() }
Write-Host "Собрано: $zip"

# 2. Секреты вне проекта: ключ подписи cookie и ключи VAPID — постоянные (сменишь — все выйдут, подписки на напоминания отвалятся)
$secretDir = Join-Path $env:LOCALAPPDATA 'lazycoach-deploy'
New-Item -ItemType Directory -Force $secretDir | Out-Null
$secretFile = Join-Path $secretDir "$Name-cookie-secret.txt"
if (-not (Test-Path $secretFile)) { New-RandomHex 32 | Set-Content -NoNewline -Encoding ascii $secretFile }
$secret = (Get-Content -Raw $secretFile).Trim()
$vapidFile = Join-Path $secretDir "$Name-vapid.json"
if (-not (Test-Path $vapidFile)) {
  $gen = "const c=require('crypto');for(;;){const e=c.createECDH('prime256v1');e.generateKeys();const p=e.getPrivateKey();if(p.length===32){console.log(JSON.stringify({pub:e.getPublicKey('base64url'),priv:p.toString('base64url')}));break}}"
  node -e $gen | Set-Content -Encoding ascii $vapidFile
}
$vapid = Get-Content -Raw $vapidFile | ConvertFrom-Json
if (-not $vapid.pub -or -not $vapid.priv) { throw "Не удалось создать ключи VAPID ($vapidFile)" }

# 3. База данных (serverless YDB) и служебный аккаунт функции — создаются один раз
$db = $null
try { $db = Invoke-Yc @('ydb', 'database', 'get', '--name', $DbName) } catch { $db = $null }
if (-not $db) { $db = Invoke-Yc @('ydb', 'database', 'create', '--name', $DbName, '--serverless') }
for ($i = 0; $i -lt 30 -and $db.status -ne 'RUNNING'; $i++) { Start-Sleep -Seconds 10; $db = Invoke-Yc @('ydb', 'database', 'get', '--name', $DbName) }
if ($db.status -ne 'RUNNING') { throw "База $DbName не запустилась: $($db.status)" }
# ydb-sdk 5 берёт имя базы из пути адреса: grpcs://host:2135/?database=/ru-central1/… → grpcs://host:2135/ru-central1/…
$conn = $db.endpoint -replace '/\?database=/', '/'
$sa = $null
try { $sa = Invoke-Yc @('iam', 'service-account', 'get', '--name', $SaName) } catch { $sa = $null }
if (-not $sa) { $sa = Invoke-Yc @('iam', 'service-account', 'create', '--name', $SaName) }
$bindings = Invoke-Yc @('ydb', 'database', 'list-access-bindings', '--name', $DbName)
if (-not ($bindings | Where-Object { $_.role_id -eq 'ydb.editor' -and $_.subject.id -eq $sa.id })) {
  Invoke-Yc @('ydb', 'database', 'add-access-binding', '--name', $DbName, '--role', 'ydb.editor', '--service-account-id', $sa.id) | Out-Null
}
Write-Host "База: $DbName ($($db.id)), служебный аккаунт: $SaName"

# 4. Функция
$fn = $null
try { $fn = Invoke-Yc @('serverless', 'function', 'get', '--name', $Name) } catch { $fn = $null }
if (-not $fn) { $fn = Invoke-Yc @('serverless', 'function', 'create', '--name', $Name, '--description', 'Lazy Coach: app, accounts, sync') }
$gw0 = $null
try { $gw0 = Invoke-Yc @('serverless', 'api-gateway', 'get', '--name', $Name) } catch { $gw0 = $null }
$vapidSubject = if ($gw0) { "https://$($gw0.domain)/" } else { 'https://functions.yandexcloud.net/' }

# Старый общий вход: из параметров или из текущей версии функции (чтобы не просить пароль при каждой выкладке)
$legacy = @{}
if ($Login -and $Password) {
  $salt = New-RandomHex 16
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $legacy = @{ LC_LOGIN = $Login; LC_SALT = $salt; LC_PASS_SHA256 = (Get-Hex ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($salt + $Password)))) }
} else {
  try {
    $cur = Invoke-Yc @('serverless', 'function', 'version', 'get-by-tag', '--function-id', $fn.id, '--tag', '$latest')
    foreach ($k in @('LC_LOGIN', 'LC_SALT', 'LC_PASS_SHA256')) { if ($cur.environment.$k) { $legacy[$k] = $cur.environment.$k } }
  } catch { $legacy = @{} }
  if ($legacy.Count -ne 3) { $legacy = @{} }
}
$envPairs = [ordered]@{
  LC_SECRET = $secret; LC_SIGNUP = $Signup; LC_SPACE_MB = "$SpaceMb"; YDB_CONNECTION_STRING = $conn
  VAPID_PUBLIC = $vapid.pub; VAPID_PRIVATE = $vapid.priv; VAPID_SUBJECT = $vapidSubject
}
if ($Contact) { $envPairs['LC_CONTACT'] = ($Contact -replace ',', ';') }   # запятая разделяет переменные в yc
foreach ($k in $legacy.Keys) { $envPairs[$k] = $legacy[$k] }
$envArg = ($envPairs.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ','

Invoke-Yc @('serverless', 'function', 'version', 'create', '--function-id', $fn.id, '--runtime', 'nodejs22', '--entrypoint', 'index.handler',
  '--memory', '256m', '--execution-timeout', '20s', '--source-path', $zip, '--service-account-id', $sa.id,
  '--environment', $envArg) | Out-Null
Invoke-Yc @('serverless', 'function', 'allow-unauthenticated-invoke', '--id', $fn.id) | Out-Null
Write-Host "Функция: $($fn.id)$(if ($legacy.Count) { ' · старый общий вход сохранён' })"

# Таймер напоминаний: раз в 10 минут вызывает функцию от имени служебного аккаунта
$fnBind = Invoke-Yc @('serverless', 'function', 'list-access-bindings', '--id', $fn.id)
if (-not ($fnBind | Where-Object { $_.role_id -eq 'functions.functionInvoker' -and $_.subject.id -eq $sa.id })) {
  Invoke-Yc @('serverless', 'function', 'add-access-binding', '--id', $fn.id, '--role', 'functions.functionInvoker', '--service-account-id', $sa.id) | Out-Null
}
$trName = "$Name-remind"
$tr = $null
try { $tr = Invoke-Yc @('serverless', 'trigger', 'get', '--name', $trName) } catch { $tr = $null }
if (-not $tr) {
  Invoke-Yc @('serverless', 'trigger', 'create', 'timer', '--name', $trName, '--cron-expression', '0/10 * ? * * *',
    '--invoke-function-id', $fn.id, '--invoke-function-service-account-id', $sa.id) | Out-Null
}
Write-Host "Таймер напоминаний: $trName (раз в 10 минут)"

# 5. API Gateway
$spec = (Get-Content -Raw (Join-Path $PSScriptRoot 'gateway.yaml')).Replace('${FUNCTION_ID}', $fn.id)
$specFile = Join-Path $env:TEMP 'lazycoach-gateway.yaml'
Set-Content -Encoding utf8 $specFile $spec
$gw = $null
try { $gw = Invoke-Yc @('serverless', 'api-gateway', 'get', '--name', $Name) } catch { $gw = $null }
if ($gw) { $gw = Invoke-Yc @('serverless', 'api-gateway', 'update', '--id', $gw.id, '--spec', $specFile) }
else { $gw = Invoke-Yc @('serverless', 'api-gateway', 'create', '--name', $Name, '--spec', $specFile, '--description', 'Lazy Coach') }
Write-Host ""
Write-Host "Готово: https://$($gw.domain)/" -ForegroundColor Green
Write-Host "Регистрация: $Signup. Новый сервер? Первый аккаунт создаётся без приглашения: https://$($gw.domain)/signup"

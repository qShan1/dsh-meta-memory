# 用法：
#   .\install.ps1                # 安装到默认 DSH 桌面 profile 并自检
#   .\install.ps1 -Profile <dir> # 指定 profile 目录
#   .\install.ps1 -DryRun        # 只看会改什么，不落盘
param(
  [string]$Profile = '',
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'scripts\install.mjs'
$doctor = Join-Path $PSScriptRoot 'scripts\doctor.mjs'
$argsList = @($script)
if ($Profile -ne '') { $argsList += @('--profile', $Profile) }
if ($DryRun) { $argsList += '--dry-run' }
& node @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if (-not $DryRun) {
  $doctorArgs = @($doctor)
  if ($Profile -ne '') { $doctorArgs += @('--profile', $Profile) }
  & node @doctorArgs
  exit $LASTEXITCODE
}
param()
$ErrorActionPreference='Stop'
$projectRoot=Split-Path $PSScriptRoot -Parent
$creatorPath=if ($env:COCOS_CREATOR_EXE) { $env:COCOS_CREATOR_EXE } else { 'D:\editers\Creator\3.8.8\CocosCreator.exe' }
if (!(Test-Path -LiteralPath $creatorPath)) { throw 'Set COCOS_CREATOR_EXE to Creator 3.8.8.' }
& node (Join-Path $PSScriptRoot 'generate-project.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Project generation failed.' }
$logDirectory=Join-Path $projectRoot 'logs'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
$logPath=Join-Path $logDirectory "build-$stamp.log"
$configPath=Join-Path $projectRoot 'build-web.json'
$arguments=@('--project',('"'+$projectRoot+'"'),'--build',('"configPath='+$configPath+';logDest='+$logPath+'"'))
$process=Start-Process -FilePath $creatorPath -ArgumentList $arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory "stdout-$stamp.log") -RedirectStandardError (Join-Path $logDirectory "stderr-$stamp.log")
$handle=$process.Handle
Write-Host "Creator PID $($process.Id); log: $logPath"
$process.WaitForExit()
if ($process.ExitCode -ne 36) { throw "Creator failed: $($process.ExitCode). See $logPath" }
$entry=Join-Path $projectRoot 'build\web\index.html'
if (!(Test-Path -LiteralPath $entry)) { throw 'Creator returned success without a Web entry.' }
Write-Host "Creator build successful: $entry"

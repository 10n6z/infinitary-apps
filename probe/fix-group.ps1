$ErrorActionPreference='Continue'
"$([Environment]::OSVersion.Version) $((Get-CimInstance Win32_OperatingSystem).Caption)"
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V* | Format-Table FeatureName,State -AutoSize
Get-LocalGroup -SID S-1-5-32-578 | Format-List Name,SID
$t=[IO.File]::ReadAllText("$pwd/src/core/environments/runtimeFacts.ts")
$j=[regex]::Match($t,'JOINS_GROUP =\s*"(.*)";').Groups[1].Value.Replace('\\','\')
$cmd='Start-Process powershell -Verb RunAs -ArgumentList "-Command ' + $j + '; Enable-WindowsOptionalFeature -Online -All -FeatureName Microsoft-Hyper-V"'
"RUNS $cmd"
Set-Content "$env:RUNNER_TEMP\c.ps1" ($cmd + ' -Wait -WindowStyle Hidden')
"before:"; Get-LocalGroupMember -SID S-1-5-32-578 | Format-Table Name
$p=Start-Job { param($f) & powershell -NoProfile -File $f } -ArgumentList "$env:RUNNER_TEMP\c.ps1"
Wait-Job $p -Timeout 240 | Out-Null; Receive-Job $p
"after:"; Get-LocalGroupMember -SID S-1-5-32-578 | Format-Table Name
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V | Format-Table FeatureName,State -AutoSize

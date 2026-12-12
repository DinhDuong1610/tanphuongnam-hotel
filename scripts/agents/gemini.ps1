<#
.SYNOPSIS
  Dispatch work to the Gemini agent running inside Antigravity via its local agentapi.
.EXAMPLE
  ./scripts/agents/gemini.ps1 new  -Task FE-01            # starts a conversation from .agents/tasks/FE-01.md
  ./scripts/agents/gemini.ps1 send -Task FE-01 -Message "Rework: ..."   # follow-up in the same conversation
  ./scripts/agents/gemini.ps1 status -Task FE-01
#>
param(
  [Parameter(Mandatory)][ValidateSet('new', 'send', 'status')][string]$Action,
  [Parameter(Mandatory)][string]$Task,
  [string]$Message,
  [string]$Model = 'pro'
)
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$StateDir = Join-Path $Repo '.agents\state'
New-Item -ItemType Directory -Force $StateDir | Out-Null
$StateFile = Join-Path $StateDir "gemini-$Task.json"
$AgentApi = Join-Path $env:USERPROFILE '.gemini\antigravity\bin\agentapi.bat'

function Connect-Antigravity {
  $live = Get-Process -Name language_server -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id
  if (-not $live) { throw 'Antigravity is not running (no language_server process). Open Antigravity first.' }
  $hub = Get-ChildItem (Join-Path $env:USERPROFILE '.gemini\antigravity\daemon\hub_*.json') |
    Sort-Object LastWriteTime -Descending |
    ForEach-Object { Get-Content $_ -Raw | ConvertFrom-Json } |
    Where-Object { $live -contains $_.pid } | Select-Object -First 1
  if (-not $hub) { throw 'No hub file matches the running Antigravity language server.' }
  $env:ANTIGRAVITY_LS_ADDRESS = "127.0.0.1:$($hub.httpPort)"
  $env:ANTIGRAVITY_CSRF_TOKEN = $hub.csrfToken
}

function Invoke-AgentApi([string[]]$ArgList) {
  $out = & $AgentApi @ArgList 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "agentapi failed: $out" }
  return $out | ConvertFrom-Json
}

Connect-Antigravity
switch ($Action) {
  'new' {
    $taskFile = Join-Path $Repo ".agents\tasks\$Task.md"
    if (-not (Test-Path $taskFile)) { throw "Missing $taskFile" }
    $prompt = @"
You are the FRONTEND engineer of the Tan Phuong Nam Hotel project. The PM/Lead (Claude) assigns you task $Task.
Main repo: $Repo . Read $Repo\AGENTS.md and $Repo\GEMINI.md, then the task file $taskFile and follow it exactly.
Work only inside the worktree named in the task. Run the required tests yourself.
When finished, write your report to $Repo\.agents\outbox\$Task.md (template: $Repo\.agents\templates\report.md). Writing that file is the completion signal, so write it last.
Do not ask the PM questions interactively: record assumptions in the report and keep going.
"@
    $res = Invoke-AgentApi @('new-conversation', "--model=$Model", "--title=$Task", $prompt)
    $id = $res.response.newConversation.conversationId
    @{ task = $Task; conversationId = $id; startedAt = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content $StateFile -Encoding utf8
    Write-Output "STARTED $Task conversation=$id"
  }
  'send' {
    if (-not $Message) { throw '-Message is required' }
    $id = (Get-Content $StateFile -Raw | ConvertFrom-Json).conversationId
    Invoke-AgentApi @('send-message', $id, $Message) | Out-Null
    Write-Output "SENT to $Task conversation=$id"
  }
  'status' {
    $id = (Get-Content $StateFile -Raw | ConvertFrom-Json).conversationId
    $done = Test-Path (Join-Path $Repo ".agents\outbox\$Task.md")
    Write-Output "TASK=$Task conversation=$id reportPresent=$done"
  }
}

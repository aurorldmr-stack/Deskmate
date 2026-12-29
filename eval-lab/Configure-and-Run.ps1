param([switch]$RunLive, [ValidateSet('openai','deepseek')][string]$Provider)
$ErrorActionPreference = 'Stop'
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'config.json') -Raw | ConvertFrom-Json
if (-not $Provider) { $Provider = $env:DESKMATE_PROVIDER }
if (-not $Provider) { $Provider = $config.provider }
if (-not $Provider) { $Provider = 'openai' }
if ($Provider -notin @('openai','deepseek')) { throw 'Unsupported provider' }
$env:DESKMATE_PROVIDER = $Provider
$keyName = if ($Provider -eq 'deepseek') { 'DEEPSEEK_API_KEY' } else { 'OPENAI_API_KEY' }
if (-not [Environment]::GetEnvironmentVariable($keyName, 'Process')) {
    $secureKey = Read-Host "$Provider API key (hidden; kept only in this process)" -AsSecureString
    $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
    try {
        $enteredKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
        if ($enteredKey -notmatch '^[\x21-\x7e]{16,512}$') { throw 'Invalid key format. Enter only the API key, not a command.' }
        [Environment]::SetEnvironmentVariable($keyName, $enteredKey, 'Process')
        $enteredKey = $null
    }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer); $secureKey.Dispose() }
}
foreach ($role in @('simulator','target','evaluator','optimizer')) {
    $variable = 'DESKMATE_MODEL_' + $role.ToUpperInvariant()
    if ($PSBoundParameters.ContainsKey('Provider')) {
        # Explicit provider selection resets previous provider's model overrides.
        [Environment]::SetEnvironmentVariable($variable, $null, 'Process')
    }
    if (-not [Environment]::GetEnvironmentVariable($variable, 'Process')) {
        $model = if ($Provider -eq 'deepseek') { 'deepseek-flash' } else { $config.models.$role }
        if (-not $model) { $model = Read-Host "Model ID for $role (must be available in your API account)" }
        if (-not $model.Trim()) { throw "A model ID is required for $role" }
        if ($model.Trim() -notmatch '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' -or $model.Trim() -match '^sk-') {
            throw 'Invalid model name. Do not enter an API key or command here. Configuration stopped.'
        }
        [Environment]::SetEnvironmentVariable($variable, $model.Trim(), 'Process')
    }
}
& node (Join-Path $PSScriptRoot 'run.mjs') --preflight
if ($LASTEXITCODE -ne 0) { throw 'Configuration incomplete' }
if ($RunLive) {
    Write-Host 'TEST ONLY: API requests incur charges. No Nano access or deployment.'
    & node (Join-Path $PSScriptRoot 'run.mjs') --live
    if ($LASTEXITCODE -ne 0) { throw 'Evaluation stopped; inspect its saved error records.' }
} else {
    Write-Host 'Local configuration ready. No API request has been sent.'
    Write-Host 'In this same terminal: node run.mjs --live'
}

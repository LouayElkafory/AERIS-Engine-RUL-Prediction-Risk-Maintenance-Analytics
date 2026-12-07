param(
    [switch]$Retrain,
    [switch]$RestartServices
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonEnvironment = Join-Path $ProjectRoot '.venv'
$PythonExecutable = Join-Path $PythonEnvironment 'Scripts\python.exe'

Push-Location $ProjectRoot
try {
    if (-not (Test-Path -LiteralPath $PythonExecutable)) {
        $pythonLauncher = Get-Command py -ErrorAction SilentlyContinue
        if (-not $pythonLauncher) { throw 'Python 3.12 is required. Install it and enable the Windows py launcher.' }
        & py -3.12 -m venv $PythonEnvironment
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the project virtual environment.' }
    }

    & $PythonExecutable -m pip install -r backend\requirements.txt -r backend\requirements-dev.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the backend requirements.' }

    if ($Retrain) {
        & $PythonExecutable -m pip install -r requirements-notebooks.txt
        if ($LASTEXITCODE -ne 0) { throw 'Could not install the notebook requirements.' }
        & $PythonExecutable backend\scripts\execute_notebooks.py
        if ($LASTEXITCODE -ne 0) { throw 'Notebook workflow failed. See the last notebook cell error above.' }
    }

    & $PythonExecutable backend\scripts\export_runtime_artifacts.py
    if ($LASTEXITCODE -ne 0) { throw 'Could not export the current evaluation metrics and reserved upload sample.' }

    if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'frontend\node_modules'))) {
        Push-Location (Join-Path $ProjectRoot 'frontend')
        try {
            & npm ci
            if ($LASTEXITCODE -ne 0) { throw 'Could not install frontend dependencies.' }
        } finally { Pop-Location }
    }
    Push-Location (Join-Path $ProjectRoot 'frontend')
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend production build failed.' }
    } finally { Pop-Location }

    $apiListener = Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object -First 1
    $uiListener = Get-NetTCPConnection -State Listen -LocalPort 5173 -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($RestartServices) {
        foreach ($listener in @($apiListener, $uiListener) | Where-Object { $_ }) {
            $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
            $systemPython = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'
            $expectedPython = $listener.LocalPort -eq 8000 -and $processInfo.CommandLine -match 'uvicorn backend\.app\.main:app' -and ($processInfo.ExecutablePath -eq $PythonExecutable -or $processInfo.ExecutablePath -eq $systemPython)
            $frontendPath = Join-Path $ProjectRoot 'frontend'
            $expectedVite = $listener.LocalPort -eq 5173 -and $processInfo.CommandLine -match 'vite' -and $processInfo.CommandLine.Contains($frontendPath)
            if (-not ($expectedPython -or $expectedVite)) {
                throw "Port $($listener.LocalPort) belongs to another process. Stop it before restarting Aeris."
            }
            Stop-Process -Id $listener.OwningProcess -Force
        }
        $apiListener = $null
        $uiListener = $null
    }
    if (-not $apiListener) {
        Start-Process -FilePath $PythonExecutable -ArgumentList @('-m', 'uvicorn', 'backend.app.main:app', '--host', '127.0.0.1', '--port', '8000') -WorkingDirectory $ProjectRoot -WindowStyle Hidden | Out-Null
    }
    if (-not $uiListener) {
        Start-Process -FilePath $env:ComSpec -ArgumentList @('/c', 'npm run dev -- --host 127.0.0.1') -WorkingDirectory (Join-Path $ProjectRoot 'frontend') -WindowStyle Hidden | Out-Null
    }

    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 3
            $uiStatus = (Invoke-WebRequest 'http://127.0.0.1:5173/your-file' -UseBasicParsing -TimeoutSec 3).StatusCode
            if ($health.status -eq 'ready' -and $health.engine_count -eq 80 -and $uiStatus -eq 200) { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ready) { throw 'Aeris did not become ready. Check ports 8000 and 5173 and the backend startup logs.' }

    Write-Host 'Aeris is running.'
    Write-Host 'Dashboard: http://127.0.0.1:5173'
    Write-Host 'API docs:  http://127.0.0.1:8000/docs'
    Write-Host 'Use -Retrain to rebuild feature snapshots and execute the presentation notebook.'
} finally {
    Pop-Location
}

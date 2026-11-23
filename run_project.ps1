$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectDir

$Python = Join-Path $ProjectDir ".venv\Scripts\python.exe"
if (-not (Test-Path $Python)) {
    py -3.12 -m venv (Join-Path $ProjectDir ".venv")
    if ($LASTEXITCODE -ne 0) { throw "Could not create the Python virtual environment." }
}

& $Python -m pip install -r (Join-Path $ProjectDir "requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }

New-Item -ItemType Directory -Force (Join-Path $ProjectDir "executed") | Out-Null
$Notebooks = @(
    "CMAPSS_FD001_02_Preprocessing_Features_CLEANED.ipynb",
    "CMAPSS_FD001_03_1_RUL_Regression_PRESENTATION.ipynb"
)
foreach ($Notebook in $Notebooks) {
    & $Python -m jupyter nbconvert --to notebook --execute --ExecutePreprocessor.timeout=-1 `
        --output-dir (Join-Path $ProjectDir "executed") $Notebook
    if ($LASTEXITCODE -ne 0) { throw "Notebook execution failed: $Notebook" }
}

Write-Host "Project finished. Executed notebooks are in .\executed and generated data is in .\processed."

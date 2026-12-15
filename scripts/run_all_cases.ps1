$ErrorActionPreference = "Stop"

$PythonExe = Join-Path $PSScriptRoot "..\venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    $PythonExe = "python"
}

if (-not $env:LLM_PROVIDER) {
    if (Test-Path (Join-Path $PSScriptRoot "..\.env")) {
        Write-Host "Using LLM configuration from .env"
    } else {
        Write-Host "No .env found; defaulting LLM_PROVIDER=stub for offline execution."
        $env:LLM_PROVIDER = "stub"
    }
}

$SessionFile = Join-Path $PSScriptRoot "..\session.json"
if (Test-Path $SessionFile) {
    Remove-Item $SessionFile -Force
}

Write-Host "=== Running Case A (shortest, starting session) ==="
& $PythonExe run.py --scene datasets/case_a.json --request "Find three routes and recommend the shortest." --out results/result_A.json --session $SessionFile

Write-Host "=== Running Case B (same session: update obstacles + max_altitude=4) ==="
& $PythonExe run.py --scene datasets/case_a.json --request "Use case B obstacles and limit altitude to 4 m." --out results/result_B.json --session $SessionFile

Write-Host "=== Running Case B Clearance (same session: greatest clearance) ==="
& $PythonExe run.py --scene datasets/case_a.json --request "Now find the route with the greatest clearance among the feasible routes." --out results/result_B_clearance.json --session $SessionFile

Write-Host "=== Running Case C (infeasible wall scene) ==="
& $PythonExe run.py --scene datasets/case_c.json --request "Find three routes and recommend the shortest." --out results/result_C.json

if (Test-Path $SessionFile) {
    Remove-Item $SessionFile -Force
}

Write-Host "All public case runs completed."

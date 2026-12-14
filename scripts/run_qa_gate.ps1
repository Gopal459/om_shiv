$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

Write-Host "=== [Propira QA Gate] 1/3 Running CRM & Governance Guard Tests ==="
& "$RepoRoot\.venv\Scripts\python.exe" -m pytest `
  backend/tests/test_crm_full_matrix_guard.py `
  backend/tests/test_crm_qa_round4_regression.py `
  backend/tests/test_assignment_and_sla.py `
  backend/tests/test_governance_rules.py `
  backend/tests/test_health.py `
  -q
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== [Propira QA Gate] 2/3 TypeScript Check (Admin CRM: frontend/) ==="
Push-Location "$RepoRoot\frontend"
npx tsc --noEmit
$feCode = $LASTEXITCODE
Pop-Location
if ($feCode -ne 0) { exit $feCode }

Write-Host "=== [Propira QA Gate] 3/3 TypeScript Check (Public Website: website/) ==="
Push-Location "$RepoRoot\website"
npx tsc --noEmit
$webCode = $LASTEXITCODE
Pop-Location
if ($webCode -ne 0) { exit $webCode }

Write-Host "=== [Propira QA Gate] ALL CHECKS PASSED ==="

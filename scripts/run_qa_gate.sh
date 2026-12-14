#!/usr/bin/env sh
set -e

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

echo "=== [Propira QA Gate] 1/3 Running CRM & Governance Guard Tests ==="
if [ -x "$REPO_ROOT/.venv/Scripts/python.exe" ]; then
  PY="$REPO_ROOT/.venv/Scripts/python.exe"
elif [ -x "$REPO_ROOT/.venv/bin/python" ]; then
  PY="$REPO_ROOT/.venv/bin/python"
else
  PY="python"
fi

"$PY" -m pytest \
  backend/tests/test_crm_full_matrix_guard.py \
  backend/tests/test_crm_qa_round4_regression.py \
  backend/tests/test_assignment_and_sla.py \
  backend/tests/test_governance_rules.py \
  backend/tests/test_health.py \
  -q

echo "=== [Propira QA Gate] 2/3 TypeScript Check (Admin CRM: frontend/) ==="
(cd "$REPO_ROOT/frontend" && node ./node_modules/typescript/bin/tsc --noEmit)

echo "=== [Propira QA Gate] 3/3 TypeScript Check (Public Website: website/) ==="
(cd "$REPO_ROOT/website" && node ./node_modules/typescript/bin/tsc --noEmit)

echo "=== [Propira QA Gate] ALL CHECKS PASSED ==="

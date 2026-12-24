#!/usr/bin/env bash
# Full CI-equivalent checks of the checked-out tree. Exits non-zero at the first failing one.
set -euo pipefail
cd "$(dirname "$0")/.."

# step <name> <hint shown on failure> <command...>
step() {
    local name="$1" hint="$2"
    shift 2
    echo "[gate] $name"
    "$@" || { echo "[gate] $name FAILED — $hint" >&2; exit 1; }
}

step "format check" "run 'npm run format' and commit the result" npm run format:check
step "lint" "fix the findings" npm run lint
step "type check" "fix the findings" npx tsc --noEmit
step "tests" "fix the failing tests" npm run test:coverage -- --watchAll=false
step "visual regression (e2e)" \
    "review with 'npx playwright show-report'; for an intended change run 'npm run test:e2e -- --update-snapshots' and commit the baseline" \
    npm run test:e2e

echo "[gate] all checks passed"

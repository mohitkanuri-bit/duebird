#!/usr/bin/env bash
# Every check in order. Stops at the first failure, so nothing red can be pushed by accident.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run lint
npm run types
npm test
npm run build
npm run e2e
python3 scripts/scan_secrets.py
echo "All checks passed."

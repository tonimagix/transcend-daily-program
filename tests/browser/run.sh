#!/bin/sh
# Runs every browser check against a fresh local copy of the app. From the repository root: sh tests/browser/run.sh
# Needs once: pip install playwright pillow openpyxl && playwright install chromium && npm install --no-save axe-core
cd "$(dirname "$0")/../.." || exit 1
fail=0
node tests/browser/offline_helper.test.mjs | tail -1 || fail=1
for t in flows steady review city quiet legal twice cruises swap eo voyage old_links sizes access; do
  pkill -f "server/dev.mjs" 2>/dev/null; sleep 1
  node server/dev.mjs > /tmp/tc-dev.log 2>&1 &
  sleep 4
  echo "== $t"
  python3 tests/browser/$t.py > /tmp/tc-$t.log 2>&1 || fail=1
  grep -v "^PASS" /tmp/tc-$t.log | tail -12
done
pkill -f "server/dev.mjs" 2>/dev/null
[ $fail = 0 ] && echo "ALL BROWSER CHECKS PASSED" || echo "SOMETHING FAILED, see /tmp/tc-*.log"
exit $fail

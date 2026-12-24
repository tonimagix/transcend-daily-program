#!/bin/sh
# Runs every browser check against a fresh local copy of the app. From the repository root: sh tests/browser/run.sh
# Needs once: pip install playwright pillow openpyxl && playwright install chromium && npm install --no-save axe-core
cd "$(dirname "$0")/../.." || exit 1
fail=0
# The local server runs without an AI, whatever keys the machine has set: the checks expect that, and answer in the
# AI's place where a check is about it. So no real AI is ever asked by a test.
node tests/browser/offline_helper.test.mjs | tail -1 || fail=1
# The mid-cruise question opens by itself on the middle day of a cruise, which is the day most checks stand on. It has its
# own check (pulse). For all the others the server switches it off, the way TC_MIDCRUISE=off does on the live site.
# The review reminder opens by itself on the last evening and the last morning; it has its own check (nudge).
for t in flows steady review city quiet legal twice cruises swap eo assist weather pulse nudge survey ship guests long lock dayphoto voyage old_links sizes access fraud ships brand after design; do
  [ -n "$dev" ] && kill "$dev" 2>/dev/null; sleep 1
  [ "$t" = pulse ] && ask=on || ask=off
  [ "$t" = nudge ] && nudge=on || nudge=off
  env -u ANTHROPIC_API_KEY -u TC_CLAUDE_KEY TC_MIDCRUISE=$ask TC_REVIEWNUDGE=$nudge node server/dev.mjs > /tmp/tc-dev.log 2>&1 &
  dev=$!
  sleep 4
  echo "== $t"
  python3 tests/browser/$t.py > /tmp/tc-$t.log 2>&1 || fail=1
  grep -v "^PASS" /tmp/tc-$t.log | tail -12
done
[ -n "$dev" ] && kill "$dev" 2>/dev/null
[ $fail = 0 ] && echo "ALL BROWSER CHECKS PASSED" || echo "SOMETHING FAILED, see /tmp/tc-*.log"
exit $fail

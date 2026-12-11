#!/usr/bin/env bash
# Run the suite N times (default 10) and keep the FULL log of every run, so a
# flake can be identified from its failing cases instead of guessed at.
#   ./tests/run-suite.sh          -> ten runs
#   MIQAT_LOG_DIR=/some/dir ./tests/run-suite.sh 20
set -u
N="${1:-10}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="${MIQAT_LOG_DIR:-/tmp/miqat-suite-logs}"
mkdir -p "$DIR"
fails=0
for i in $(seq 1 "$N"); do
  log="$DIR/run-$(date +%Y%m%d-%H%M%S)-$i.log"
  if node "$HERE/run-all.js" >"$log" 2>&1; then
    printf 'run %2d: %s\n' "$i" "$(grep -E '^TOTAL' "$log")"
  else
    fails=$((fails + 1))
    printf 'run %2d: FAILED (log: %s)\n' "$i" "$log"
    grep -E '^FAIL' "$log" | head -10
  fi
done
printf '%d run(s) failed; logs kept in %s\n' "$fails" "$DIR"
exit $((fails > 0 ? 1 : 0))

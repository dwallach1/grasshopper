#!/usr/bin/env bash
# Steward runtime check: every steward venv exists and its imports work. Exit 0 = healthy, 1 = broken.
# Ledger reachability (HTTPS, read-only): cd /workspace/<steward> && .venv/bin/python steward_rpc.py <steward>
#   bash /workspace/grasshopper/stewards/doctor.sh [steward ...]   (fix anything it reports with sync_box.sh)
# STEWARD_BOX_ROOT overrides /workspace (tests); DOCTOR_IMPORTS_ONLY=1 skips the file checks (sync_box.sh probe).
set -uo pipefail
box="${STEWARD_BOX_ROOT:-/workspace}"
fix="bash $(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/sync_box.sh"
# steward | modules the scripts import (helpers resolve from the steward dir) | files the stewards invoke
checks=(
  "bandit|base58 requests solders.keypair solders.transaction psycopg db_connect load_secrets steward_rpc|live_trade_clip.py paper_bank20.py clip_common.py mark_clip.py exit_clip.py pnl_snapshot.py pass_marks.py close_lesson.py steward_rpc.py db_connect.py load_secrets.py requirements.txt"
  "oddsborne|polymarket_us psycopg db_connect load_secrets steward_rpc|pm_enter.py pm_exit.py pm_watch.py pm_fills_sync.py pm_pnl_snapshot.py pm_session_notes.py pm_decision_markets.py close_lesson.py steward_rpc.py db_connect.py load_secrets.py requirements.txt"
  "quantanamo|requests steward_rpc|pass_marks.py line_watch.py earnings_implied.py earnings_sheet.py rank_score.py exit_ratchet.py size_mirror.py rule_flags.py symbol_sectors.py forward_track.py build_forward_events.py phase4_forward.py lot_marks.py book_state.py narrate.py letter.py paper_rule_daily.py pass_later.py research/phase3_nominees.json steward_rpc.py requirements.txt"
)
broken=0
for row in "${checks[@]}"; do
  IFS='|' read -r steward modules files <<<"$row"
  dir="$box/$steward"; py="$dir/.venv/bin/python"
  if [ $# -gt 0 ] && [[ " $* " != *" $steward "* ]]; then continue; fi
  [ -d "$dir" ] || { echo "$steward: skip (no $dir on this box)"; continue; }
  problems=()
  if [ -z "${DOCTOR_IMPORTS_ONLY:-}" ]; then
    for f in $files; do [ -f "$dir/$f" ] || problems+=("missing $f"); done
  fi
  if [ ! -x "$py" ] || ! "$py" -c 'pass' >/dev/null 2>&1; then
    problems+=("no working venv at $dir/.venv")
  else
    # shellcheck disable=SC2086
    [ -z "${DOCTOR_IMPORTS_ONLY:-}" ] || modules="${modules// db_connect load_secrets steward_rpc/}"
    bad="$(cd "$dir" && "$py" - $modules <<'PY' 2>&1
import importlib, sys
bad = []
for name in sys.argv[1:]:
    try:
        importlib.import_module(name)
    except Exception as exc:
        bad.append(f"{name} ({type(exc).__name__})")
print(", ".join(bad))
PY
)"
    [ -z "$bad" ] || problems+=("imports broken: $bad")
  fi
  if [ ${#problems[@]} -eq 0 ]; then
    echo "$steward: ok ($("$py" -c 'import sys; print(sys.version.split()[0])'), $dir/.venv)"
  else
    broken=1
    printf '%s: BROKEN: %s\n' "$steward" "$(IFS='; '; echo "${problems[*]}")"
  fi
done
if [ "$broken" -ne 0 ]; then echo "doctor: broken. Fix with: $fix"; exit 1; fi
echo "doctor: ok"

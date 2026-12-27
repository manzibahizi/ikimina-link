#!/usr/bin/env bash
# Push the next N commits (default 1) to GitHub so the history appears step by step.
# Usage: scripts/push-next.sh [N]      (first run:  git remote add origin https://github.com/<you>/<repo>.git)
set -e; cd "$(dirname "$0")/.."
N=${1:-1}
mapfile -t ALL < <(git rev-list --reverse main)
REMOTE=$(git ls-remote origin refs/heads/main 2>/dev/null | cut -f1)
IDX=-1
if [ -n "$REMOTE" ]; then for i in "${!ALL[@]}"; do [ "${ALL[$i]}" = "$REMOTE" ] && IDX=$i; done
  [ "$IDX" = "-1" ] && { echo "Remote main is not part of this history. Did you rewrite commits after pushing?"; exit 1; }; fi
T=$((IDX+N)); LAST=$((${#ALL[@]}-1)); [ "$T" -gt "$LAST" ] && T=$LAST
[ "$T" -le "$IDX" ] && { echo "Everything is already pushed."; exit 0; }
git push origin "${ALL[$T]}:refs/heads/main"
echo "Pushed commits 1..$((T+1)) of ${#ALL[@]}:"; git log --oneline --reverse | sed -n "$((IDX+2)),$((T+1))p"

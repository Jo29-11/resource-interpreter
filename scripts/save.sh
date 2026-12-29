#!/bin/sh
# Commit the given paths to this private repo: scripts/save.sh "message" path...
set -eu
message=$1
shift
git config user.name "resource-interpreter"
git config user.email "resource-interpreter@users.noreply.github.com"
for path; do
  if [ -e "$path" ]; then git add -A -- "$path"; fi
done
git diff --cached --quiet && exit 0
git commit -q -m "$message"
# --autostash, because files that aren't part of this commit may still be waiting for the next one.
git pull -q --rebase --autostash
git push -q

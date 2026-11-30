#!/bin/bash
set -e

MSG="${1:-Update Groundnut Oil OMS ($(date '+%Y-%m-%d %H:%M'))}"

# Safety check: ensure no .db files are staged
if git ls-files --cached | grep -E '\.db$' > /dev/null; then
  echo "❌ Error: A .db file is still tracked by Git! Run 'git rm --cached prisma/prod.db' first."
  exit 1
fi

git status -s

if [ -z "$(git status --porcelain)" ]; then
  echo "✅ Working tree is clean. Nothing new to commit."
  exit 0
fi

git add .
git commit -m "$MSG"
git push origin main

echo "✅ Code pushed cleanly to GitHub!"

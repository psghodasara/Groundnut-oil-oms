#!/bin/bash
set -e

VM_HOST="psg-linux@2600:1900:4000:7bdb:0:0:0:0"
VM_SCP="psg-linux@[2600:1900:4000:7bdb:0:0:0:0]"
ARCHIVE="$HOME/Projects/groundnut-oil-oms-code.tar.gz"

echo "1. Packaging code only (excluding prod.db & node_modules)..."
tar --exclude='node_modules' --exclude='.git' --exclude='.env' \
    --exclude='prisma/*.db*' --exclude='prisma/*.bak' \
    -czf "$ARCHIVE" .

echo "2. Uploading archive to Google Cloud VM..."
scp -6 "$ARCHIVE" "$VM_SCP:~/"

echo "3. Backing up live VM DB, extracting code, and restarting PM2..."
ssh "$VM_HOST" "
  cp ~/apps/Groundnut-oil-oms/prisma/prod.db ~/prod.db.backup-\$(date +%F-%H%M)
  tar -xzf ~/groundnut-oil-oms-code.tar.gz -C ~/apps/Groundnut-oil-oms
  cd ~/apps/Groundnut-oil-oms
  npm install --omit=dev
  npx prisma generate
  npx prisma db push
  pm2 restart groundnut-oil-oms
  rm -f ~/groundnut-oil-oms-code.tar.gz
"

rm -f "$ARCHIVE"
echo "✅ Code-only deploy complete! Live VM database was preserved."

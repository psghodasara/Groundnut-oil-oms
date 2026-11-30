#!/bin/bash
set -e

VM_HOST="psg-linux@2600:1900:4000:7bdb:0:0:0:0"
VM_SCP="psg-linux@[2600:1900:4000:7bdb:0:0:0:0]"
BACKUP_DIR="$HOME/Projects/groundnut-oil-oms-backups"
TIMESTAMP=$(date '+%Y-%m-%d_%H-%M-%S')

mkdir -p "$BACKUP_DIR"

echo "1. Creating safe consistent snapshot on VM..."
ssh "$VM_HOST" "
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 ~/apps/Groundnut-oil-oms/prisma/prod.db \".backup '/tmp/prod_backup.db'\"
  else
    cp ~/apps/Groundnut-oil-oms/prisma/prod.db /tmp/prod_backup.db
  fi
"

echo "2. Downloading backup to $BACKUP_DIR..."
scp -6 "$VM_SCP:/tmp/prod_backup.db" "$BACKUP_DIR/prod_${TIMESTAMP}.db"
cp "$BACKUP_DIR/prod_${TIMESTAMP}.db" "$BACKUP_DIR/latest-vm-prod.db"

# Clean up temp file on VM
ssh "$VM_HOST" "rm -f /tmp/prod_backup.db"

# Keep only the 30 most recent backups locally
ls -1t "$BACKUP_DIR"/prod_*.db 2>/dev/null | tail -n +31 | xargs -r rm -f

echo "✅ Backup saved: $BACKUP_DIR/prod_${TIMESTAMP}.db"
echo "   (Also updated: $BACKUP_DIR/latest-vm-prod.db)"

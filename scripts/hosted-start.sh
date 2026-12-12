#!/bin/sh
set -eu

: "${JOURNAL_PASSWORD:=}" "${JOURNAL_SESSION_SECRET:=}" "${JOURNAL_SECRET:=}"

# Fail closed: never start a remotely accessible passwordless journal or write
# trading history to a container filesystem that disappears on redeploy.
[ "${JOURNAL_DATA_DIR:-}" = "/data" ] || { echo "JOURNAL_DATA_DIR must be /data" >&2; exit 1; }
[ "${#JOURNAL_PASSWORD}" -ge 16 ] || { echo "Configure JOURNAL_PASSWORD (at least 16 characters)" >&2; exit 1; }
[ "${#JOURNAL_SESSION_SECRET}" -ge 32 ] || { echo "Configure a stable JOURNAL_SESSION_SECRET" >&2; exit 1; }
[ "${#JOURNAL_SECRET}" -ge 32 ] || { echo "Configure a stable JOURNAL_SECRET" >&2; exit 1; }
awk '$5 == "/data" { found=1 } END { exit !found }' /proc/self/mountinfo ||
  { echo "Persistent volume must be mounted at /data" >&2; exit 1; }
if [ -n "${RAILWAY_ENVIRONMENT_ID:-}" ] && [ "${RAILWAY_VOLUME_MOUNT_PATH:-}" != "/data" ]; then
  echo "Attach a Railway volume at /data" >&2
  exit 1
fi
# The platform mounts the volume as root; drop privileges before serving.
chown node:node /data
exec gosu node node apps/web/server.js

#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
config=/etc/caddy/Caddyfile
candidate=$(mktemp /etc/caddy/.management-response.XXXXXX)
trap 'rm -f "$candidate"' EXIT
python3 - "$config" "$candidate" <<'PY'
import sys
from pathlib import Path
source = Path(sys.argv[1]).read_text()
old = 'respond @blocked_management "Dostop je dovoljen samo prek VPN-ja." 403'
new = 'respond @blocked_management "Not Found" 404'
if old not in source:
    if new in source:
        print('Neutral response already configured.')
    else:
        raise SystemExit('Unexpected Caddy configuration; no changes made.')
else:
    assert source.count(old) == 1, 'Unexpected repeated rule; no changes made.'
Path(sys.argv[2]).write_text(source.replace(old, new))
PY
caddy validate --config "$candidate" --adapter caddyfile
backup=/var/backups/maplenpine-caddy-response-$(date -u +%Y%m%dT%H%M%SZ)
install -d -m 700 "$backup"
cp -p "$config" "$backup/Caddyfile"
install -o root -g root -m 644 "$candidate" "$config"
if ! systemctl reload caddy; then
  cp -p "$backup/Caddyfile" "$config"
  systemctl reload caddy
  echo 'Reload failed; original configuration restored.' >&2
  exit 1
fi
echo 'Applied: blocked management requests now return 404 Not Found.'

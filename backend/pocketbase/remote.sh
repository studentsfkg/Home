#!/usr/bin/env bash
# ============================================================================
# PocketBase-Brücke: läuft AUF dem Oracle-Server (über GitHub Actions / SSH).
# Aufruf:  sudo bash remote.sh <aktion> <base64-kodierter-befehl>
# Aktionen: setup | status | backup | pb | shell | logs | restart | update
# ============================================================================
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

ACTION="${1:-status}"
COMMAND="$(printf '%s' "${2:-}" | base64 -d 2>/dev/null || true)"
APP_DIR="/opt/pocketbase"
INCOMING="$(cd "$(dirname "$0")" && pwd)"

log() { printf '\n========== %s ==========\n' "$1"; }

install_docker() {
  if command -v docker >/dev/null 2>&1; then
    echo "Docker ist schon da."
    return
  fi
  log "Docker installieren"
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
}

open_firewall() {
  log "Firewall öffnen (Ports 80 + 443 in iptables)"
  # Oracles Ubuntu-Images blocken alles außer SSH; die REJECT-Regel steht am Ende.
  # Neue Regeln MÜSSEN darüber stehen, sonst wirken sie nicht.
  for PORT in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$PORT" -m state --state NEW -j ACCEPT 2>/dev/null; then
      N="$(iptables -L INPUT --line-numbers | awk '$2=="REJECT"{print $1; exit}')"
      N="${N:-1}"
      iptables -I INPUT "$N" -p tcp --dport "$PORT" -m state --state NEW -j ACCEPT
      echo "Port $PORT geöffnet (an Position $N)."
    else
      echo "Port $PORT war schon offen."
    fi
  done
  apt-get install -y iptables-persistent >/dev/null 2>&1 || true
  netfilter-persistent save >/dev/null 2>&1 || true
}

place_configs() {
  mkdir -p "$APP_DIR"
  cp "$INCOMING/docker-compose.yml" "$APP_DIR/docker-compose.yml"
  cp "$INCOMING/Caddyfile"          "$APP_DIR/Caddyfile"
  cp "$INCOMING/.env"               "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
}

wait_healthy() {
  echo "Warte auf PocketBase ..."
  for _ in $(seq 1 30); do
    if curl -fsS http://127.0.0.1:8090/api/health >/dev/null 2>&1; then
      echo "PocketBase antwortet."
      return
    fi
    sleep 2
  done
  echo "WARNUNG: PocketBase antwortet noch nicht – Logs prüfen (Aktion 'logs')."
}

do_setup() {
  install_docker
  open_firewall
  log "PocketBase einrichten in $APP_DIR"
  place_configs
  cd "$APP_DIR"
  docker compose pull
  docker compose up -d
  wait_healthy
  log "Status"
  docker compose ps
  curl -fsS http://127.0.0.1:8090/api/health && echo "  <- Gesundheit OK" || true
  # Domain für die Abschluss-Meldung laden
  set +u; . "$APP_DIR/.env"; set -u
  log "FERTIG"
  echo "Admin-Oberfläche:  https://${PB_DOMAIN}/_/"
  echo "API:               https://${PB_DOMAIN}/api/"
  echo "(Falls HTTPS noch nicht geht: DNS prüfen + Oracle-Security-List Ports 80/443 öffnen.)"
}

do_status() {
  cd "$APP_DIR"
  log "Container"
  docker compose ps
  log "Gesundheit"
  curl -fsS http://127.0.0.1:8090/api/health && echo "  <- OK" || echo "  <- antwortet nicht"
  log "Speicherplatz"
  df -h / | tail -1
  docker compose exec -T pocketbase du -sh /pb_data 2>/dev/null || true
}

do_backup() {
  cd "$APP_DIR"
  mkdir -p backups
  TS="$(date +%Y%m%d-%H%M%S)"
  log "Backup erstellen"
  # Einfaches Datei-Backup (Datenbank + Dateien). Für eine Schul-Website ausreichend.
  tar czf "backups/pb-$TS.tar.gz" pb_data
  ls -lh backups | tail -6
  echo "Backup gespeichert: $APP_DIR/backups/pb-$TS.tar.gz"
}

do_pb() {
  cd "$APP_DIR"
  log "PocketBase-Befehl: $COMMAND"
  set -f
  docker compose exec -T pocketbase /pb/pocketbase $COMMAND
  set +f
}

do_shell() {
  cd "$APP_DIR"
  log "Server-Befehl: $COMMAND"
  bash -c "$COMMAND"
}

do_logs() {
  cd "$APP_DIR"
  docker compose logs --tail=150
}

do_restart() {
  cd "$APP_DIR"
  docker compose restart
  docker compose ps
}

do_update() {
  install_docker
  cd "$APP_DIR"
  place_configs
  log "PocketBase + Caddy aktualisieren"
  docker compose pull
  docker compose up -d
  docker compose ps
}

case "$ACTION" in
  setup)   do_setup ;;
  status)  do_status ;;
  backup)  do_backup ;;
  pb)      do_pb ;;
  shell)   do_shell ;;
  logs)    do_logs ;;
  restart) do_restart ;;
  update)  do_update ;;
  *) echo "Unbekannte Aktion: $ACTION"; exit 1 ;;
esac

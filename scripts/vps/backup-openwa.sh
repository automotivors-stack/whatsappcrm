#!/usr/bin/env bash
# Backup da sessão do WhatsApp (volume do OpenWA) na VPS. Roda pelo cron (domingo, 3h) e guarda os 8 últimos.
# O OpenWA fica parado alguns segundos durante a cópia, para o arquivo sair consistente.
# Instalação e restauração: docs/deploy.md, seção "2.1 Como a VPS foi montada".
set -euo pipefail

PASTA=/root/backups
VOLUME=openwa_openwa-data
COMPOSE_DIR=/opt/openwa
MANTER=8

mkdir -p "$PASTA"
chmod 700 "$PASTA"
ARQUIVO="$PASTA/openwa-$(date +%F-%H%M).tar.gz"

cd "$COMPOSE_DIR"
docker compose stop
# Religa o OpenWA e a sessão do WhatsApp mesmo se a cópia falhar (o OpenWA não religa a sessão sozinho).
trap 'docker compose start >/dev/null; /usr/local/bin/religar-sessao.sh' EXIT
docker run --rm -v "$VOLUME":/dados:ro -v "$PASTA":/backup alpine \
  tar czf "/backup/$(basename "$ARQUIVO")" -C /dados .
chmod 600 "$ARQUIVO"

# Mantém só os $MANTER mais recentes.
ls -1t "$PASTA"/openwa-*.tar.gz | tail -n +$((MANTER + 1)) | xargs -r rm -f
echo "$(date '+%F %T') backup ok: $ARQUIVO ($(du -h "$ARQUIVO" | cut -f1))"

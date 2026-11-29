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
# Cópia com o tar do próprio servidor, direto da pasta do volume. Fica de fora só o CACHE do navegador do WhatsApp
# (recriado sozinho): a sessão (IndexedDB, Local Storage, cookies) continua inteira no backup.
ORIGEM=$(docker volume inspect -f '{{.Mountpoint}}' "$VOLUME")
tar czf "$ARQUIVO" -C "$ORIGEM" \
  --exclude='Cache' --exclude='Code Cache' --exclude='GPUCache' --exclude='GrShaderCache' \
  --exclude='DawnCache' --exclude='DawnWebGPUCache' --exclude='DawnGraphiteCache' --exclude='ShaderCache' \
  --exclude='CacheStorage' --exclude='ScriptCache' .
# Atenção: não excluir *.log: o banco da sessão (LevelDB do IndexedDB/Local Storage) grava em arquivos 000NNN.log.
chmod 600 "$ARQUIVO"

# Mantém só os $MANTER mais recentes.
ls -1t "$PASTA"/openwa-*.tar.gz | tail -n +$((MANTER + 1)) | xargs -r rm -f
echo "$(date '+%F %T') backup ok: $ARQUIVO ($(du -h "$ARQUIVO" | cut -f1))"

#!/usr/bin/env bash
# Liga a sessão do WhatsApp do bot no OpenWA. O OpenWA não religa sessões sozinho quando o container reinicia
# (visto em 28/11/2026): este script roda no boot do servidor (cron @reboot) e no fim do backup semanal.
# Sem segredo neste arquivo: a chave é lida de dentro do container na hora.
set -uo pipefail

SESSAO="${1:-dda02986-3889-46e9-9033-4d40330274fa}"   # crm-bot (docs/deploy.md, 2.1)
URL=http://127.0.0.1:2785

# Espera o OpenWA responder (até 5 minutos).
for _ in $(seq 1 60); do
  curl -fs "$URL/api/health" >/dev/null 2>&1 && break
  sleep 5
done

K=$(docker exec openwa-api cat /app/data/.api-key 2>/dev/null | tr -d '[:space:]')
if [ -z "$K" ]; then
  echo "$(date '+%F %T') religar sessão: chave do OpenWA não encontrada"
  exit 1
fi
CODIGO=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "X-API-Key: $K" "$URL/api/sessions/$SESSAO/start")
echo "$(date '+%F %T') religar sessão $SESSAO: HTTP $CODIGO"

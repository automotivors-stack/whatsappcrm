# Deploy em produção: CRM na Vercel, OpenWA na VPS

Arquitetura:

```
Lead (WhatsApp) ──► OpenWA (VPS, Docker, HTTPS) ──webhook assinado──► CRM (Vercel) ──► Turso (produção)
                       ▲                                                  │ ├──► Anthropic (IA)
                       └────────────── envios (X-API-Key) ◄───────────────┘ └──► Resend (e-mail)
```

Faça na ordem. Cada etapa diz como conferir antes de seguir. Pré-requisito: homologação concluída
(`docs/roteiro-homologacao.md`).

---

## 1. Banco de produção (Turso)

Banco **novo e vazio**, separado do de homologação (que continua para testes). Não rode o `seed` aqui.

```bash
turso db create lets-touch-base-prod
```

```bash
turso db show lets-touch-base-prod --url
```

```bash
turso db tokens create lets-touch-base-prod
```

Anote a URL (`libsql://...`) e o token. Escolha uma região do Turso próxima da região das funções da Vercel
(etapa 3.4): banco e função longe um do outro deixam cada consulta mais lenta.

Aplique as migrações **da sua máquina**, apontando só esta vez para o banco de produção (as variáveis do terminal
valem mais que o `.env`):

```bash
TURSO_DATABASE_URL="libsql://<url-de-producao>" TURSO_AUTH_TOKEN="<token-de-producao>" npm run verificar -- banco
```

Conferir: `✅ Conectado (Turso remoto)`, migrações 1 a 6, contatos 0, oportunidades 0.

---

**Migrações automáticas:** o `npm run build` roda `scripts/migrarNoBuild.mjs` antes do `next build`. No build de
produção da Vercel (`VERCEL_ENV=production`, com `TURSO_DATABASE_URL`), ele aplica as migrações pendentes; se falhar,
o build falha e a versão anterior continua no ar. Prévias e builds locais pulam. Com a integração Turso da Vercel
(prefixo `TURSO_DATABASE`), o token chega como `TURSO_DATABASE_AUTH_TOKEN`, aceito pelo sistema.

---

## 2. OpenWA na VPS

1. Use o `docker-compose.yml` **oficial** do OpenWA (já traz `restart: unless-stopped` e volumes para a sessão do
   WhatsApp sobreviver a reinícios). Siga a documentação do OpenWA para subir e criar a chave de API.
2. **HTTPS com domínio** (ex.: `openwa.seudominio.com.br`) por um proxy reverso (Caddy, Nginx ou Traefik). A Vercel
   chama o OpenWA pela internet: sem HTTPS, a chave de API trafega aberta.
3. Firewall: abra só 80/443 para o proxy. A porta interna do OpenWA (padrão 2785) não fica exposta.
4. No `.env` do OpenWA:
   - `RESOLVE_LID_TO_PHONE=true` (mensagens de contatos com identificador privado chegam com o telefone).
   - `SSRF_ALLOWED_HOSTS` **não** é necessário: a URL da Vercel é pública.
5. Crie a sessão e leia o QR Code com o **número oficial** da consultoria (etapa 6 fala do aquecimento).
6. Backup: inclua os volumes do OpenWA no backup da VPS. Perder o volume = ler o QR Code de novo.

Conferir da sua máquina (com `OPENWA_BASE_URL=https://openwa.seudominio.com.br` no `.env`):

```bash
npm run verificar -- whatsapp
```

### 2.1 Como a VPS foi montada (piloto, 28/11/2026)

Registro do que foi feito, para refazer se precisar. **Nenhum segredo fica neste arquivo**: chave do OpenWA, senha de
root e segredo do webhook ficam só no servidor e na Vercel.

| Item | Valor |
|---|---|
| Provedor | Locaweb, VPS 2 GB / 2 vCPU / 60 GB, Ubuntu 24.04 (`vps75100`, IP `179.188.194.178`) |
| OpenWA | `rmyndharis/OpenWA` em `/opt/openwa`, `docker compose` de produção (SQLite), versão 0.32.1 |
| Endereço público | `https://openwa.letstouchbase.com.br` (desde 30/11/2026; o provisório `sslip.io` foi desligado) |
| Painel do OpenWA | usuário `painel` + senha (Caddy, `basicauth`) nas telas; `/api/*` fica só com a chave, para o CRM |
| Acesso SSH | só com chave (`/etc/ssh/sshd_config.d/00-seguranca.conf`: senha desligada, root só com chave) + fail2ban |
| Sessão do bot | `crm-bot`, número 5511971621758, id `dda02986-3889-46e9-9033-4d40330274fa` |
| Webhook | `https://www.letstouchbase.com.br/api/webhooks/whatsapp`, eventos `message.received` e `message.sent` |
| Segredo do webhook | `/root/webhook-secret.txt` no servidor; o mesmo valor em `OPENWA_WEBHOOK_SECRET` na Vercel |
| Chave do OpenWA | `docker exec openwa-api cat /app/data/.api-key`; a mesma em `OPENWA_API_KEY` na Vercel |

Passo a passo (como root):

```bash
apt update && apt -y upgrade
```

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

```bash
git clone https://github.com/rmyndharis/OpenWA.git /opt/openwa && cd /opt/openwa && cp .env.example .env && echo 'RESOLVE_LID_TO_PHONE=true' >> .env && docker compose up -d --build
```

O compose de produção publica a porta só em `127.0.0.1:2785`; quem expõe para fora é o Caddy (HTTPS automático). O
`/mcp` do OpenWA fica bloqueado (404), como a documentação dele recomenda:

```bash
apt install -y caddy
```

```bash
printf 'openwa.179-188-194-178.sslip.io {\n\t@mcp path /mcp /mcp/*\n\trespond @mcp 404\n\treverse_proxy 127.0.0.1:2785\n}\n' > /etc/caddy/Caddyfile && systemctl reload caddy
```

Endereço próprio e senha nas telas do painel (30/11/2026): registro DNS `A openwa → 179.188.194.178` no registro.br e o
Caddyfile abaixo. O `read -s` pede a senha sem mostrar e sem gravar no histórico; o `/api/*` (usado pelo CRM, com a
chave) fica fora da senha extra. Cópia da configuração anterior em `/etc/caddy/Caddyfile.bak`.

```bash
read -s -p "Senha do painel: " P; echo; H=$(caddy hash-password --plaintext "$P"); unset P; echo "${H:0:4}"
```

```bash
printf 'openwa.letstouchbase.com.br {\n\t@mcp path /mcp /mcp/*\n\trespond @mcp 404\n\t@painel not path /api/*\n\tbasicauth @painel {\n\t\tpainel %s\n\t}\n\treverse_proxy 127.0.0.1:2785\n}\n' "$H" > /etc/caddy/Caddyfile && caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && systemctl reload caddy
```

#### SSH só com chave e fail2ban (30/11/2026)

A senha de root tinha aparecido em prints: o servidor passou a aceitar só chave. No computador do consultor:
`ssh-keygen -t ed25519` e `ssh-copy-id root@179.188.194.178`; testar a entrada com a chave **antes** de desligar a senha.
No servidor (deixe uma sessão aberta até testar de outra janela):

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-seguranca.conf && sshd -t && systemctl reload ssh
```

```bash
apt-get install -y fail2ban && printf '[DEFAULT]\nbantime = 1h\nfindtime = 10m\nmaxretry = 5\nignoreip = 127.0.0.1/8 ::1\n\n[sshd]\nenabled = true\n' > /etc/fail2ban/jail.local && systemctl enable --now fail2ban && fail2ban-client status sshd
```

Sem a chave (computador perdido): console de emergência da Locaweb, no painel da VPS. Guarde uma cópia de `~/.ssh`.

#### Atualizações automáticas e cópia do backup fora do servidor (30/11/2026)

Correções de segurança do Ubuntu instaladas todo dia, sem reinício automático (o WhatsApp não cai):

```bash
apt-get install -y unattended-upgrades rsync && printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades && systemctl enable --now unattended-upgrades
```

O backup semanal (`/root/backups`) é copiado para o computador do consultor (Linux) com uma chave própria que **só lê**
essa pasta (`rrsync -ro` no `authorized_keys` do root, com `restrict`). No computador do consultor:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/backup_openwa -N "" -C "backup-openwa"
```

```bash
echo "command=\"/usr/bin/rrsync -ro /root/backups\",restrict $(cat ~/.ssh/backup_openwa.pub)" | ssh root@179.188.194.178 'cat >> /root/.ssh/authorized_keys'
```

```bash
(crontab -l 2>/dev/null; echo '17 * * * * rsync -a --ignore-existing -e "ssh -i $HOME/.ssh/backup_openwa -o BatchMode=yes" root@179.188.194.178:./ $HOME/backups-openwa/ >/dev/null 2>&1; find $HOME/backups-openwa -name "openwa-*.tar.gz" -mtime +35 -delete') | crontab -
```

#### Backup diário do banco (Turso) na VPS (30/11/2026)

`scripts/vps/backup-banco.py` (só biblioteca padrão do Python) baixa todas as tabelas pela API HTTP do Turso com um token
**somente leitura** e grava `/root/backups/banco-AAAA-MM-DD-HHMM.db.gz` (SQLite compactado; guarda 14). Roda todo dia às
04:00 UTC (`/etc/cron.d/backup-banco`); a cópia para o computador do consultor é a mesma de baixo. Configuração em
`/root/.turso-backup.env` (chmod 600): `TURSO_URL=libsql://…` e `TURSO_TOKEN=…` (token read-only criado no painel do
Turso). O log (`/var/log/backup-banco.log`) mostra só tabelas e contagens.

Restaurar: `gunzip banco-….db.gz` dá um arquivo SQLite comum. Para conferir: `sqlite3 banco-….db "select count(*) from
oportunidades"`. Para subir de volta ao Turso: `turso db create <novo-nome> --from-file banco-….db` e trocar as variáveis
`TURSO_*` na Vercel.

De hora em hora (com o computador ligado) baixa só o que é novo e guarda 5 semanas em `~/backups-openwa`. Restaurar:
copie o `.tar.gz` de volta para o servidor (`scp`) e siga "Restaurar", mais abaixo nesta seção.

Sessão: painel do OpenWA → Sessões → `crm-bot` → ler o QR Code no WhatsApp do bot (Aparelhos conectados).

Webhook (segredo novo; depois, copie o mesmo valor para `OPENWA_WEBHOOK_SECRET` na Vercel e faça o Redeploy):

```bash
openssl rand -hex 32 > /root/webhook-secret.txt && chmod 600 /root/webhook-secret.txt
```

```bash
K=$(docker exec openwa-api cat /app/data/.api-key | tr -d '[:space:]'); ID=dda02986-3889-46e9-9033-4d40330274fa
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "X-API-Key: $K" -H "Content-Type: application/json" -d "{\"url\":\"https://whatsappcrm-xi-eight.vercel.app/api/webhooks/whatsapp\",\"events\":[\"message.received\",\"message.sent\"],\"secret\":\"$(cat /root/webhook-secret.txt)\"}" "http://127.0.0.1:2785/api/sessions/$ID/webhooks"
```

Esperado `201`. Para **trocar o segredo**: apague o webhook antigo no painel do OpenWA (Webhooks → lixeira), rode os
três comandos acima e atualize a Vercel. Teste pelo botão ▶ do webhook no painel: `503` = falta
`OPENWA_WEBHOOK_SECRET` no deploy (faça o Redeploy); `401` = segredo diferente entre servidor e Vercel.

`message.sent` (desde 29/11/2026): o que o consultor digita no celular do bot entra no histórico do card (só contatos
com card; o eco do que a IA e o painel enviaram é descartado). Para acrescentar o evento num webhook já cadastrado:

```bash
W=$(curl -s -H "X-API-Key: $K" "http://127.0.0.1:2785/api/sessions/$ID/webhooks" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4); echo "$W"
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X PUT -H "X-API-Key: $K" -H "Content-Type: application/json" -d '{"events":["message.received","message.sent"]}' "http://127.0.0.1:2785/api/sessions/$ID/webhooks/$W"
```

Esperado `200`.

#### Mensagens guardadas no OpenWA (2 meses)

O OpenWA guarda as mensagens no próprio banco **para sempre** por padrão. Para seguir a Política de Privacidade
(2 meses), o `.env` do OpenWA tem `MESSAGE_RETENTION_DAYS=60` (apaga diariamente as mais antigas; o histórico do card no
CRM segue a limpeza do CRM, seção 3.6). Instalação:

```bash
cd /opt/openwa && grep -q '^MESSAGE_RETENTION_DAYS=' .env && sed -i 's/^MESSAGE_RETENTION_DAYS=.*/MESSAGE_RETENTION_DAYS=60/' .env || echo 'MESSAGE_RETENTION_DAYS=60' >> .env; grep '^MESSAGE_RETENTION_DAYS' .env
```

```bash
cd /opt/openwa && docker compose up -d && sleep 30 && /usr/local/bin/religar-sessao.sh
```

#### Backup automático e religar a sessão

O OpenWA **não religa a sessão do WhatsApp sozinho** quando o container reinicia (visto em 28/11/2026: depois do
backup e do reboot a sessão ficou "Desconectada"). Por isso há dois scripts:

- `scripts/vps/religar-sessao.sh`: espera o OpenWA responder e chama `POST /api/sessions/<id>/start`. Roda no boot do
  servidor (`@reboot`) e no fim do backup.
- `scripts/vps/backup-openwa.sh`: domingo às 3h (horário do servidor, UTC) para o OpenWA, copia o volume
  `openwa_openwa-data` para `/root/backups` (guarda os 8 últimos), religa o OpenWA e a sessão. Deixa de fora só o cache
  do navegador (Cache, Code Cache, GPUCache, Dawn*Cache, Service Worker/CacheStorage…): em 29/11/2026 a sessão tinha
  1,0 GB, dos quais ~586 MB de IndexedDB (fica) e ~270 MB de cache (sai).

Instalar (como root; o texto codificado é o próprio script, porque o repositório do CRM é privado):

```bash
echo 'IyEvdXNyL2Jpbi9lbnYgYmFzaAojIExpZ2EgYSBzZXNzw6NvIGRvIFdoYXRzQXBwIGRvIGJvdCBubyBPcGVuV0EuIE8gT3BlbldBIG7Do28gcmVsaWdhIHNlc3PDtWVzIHNvemluaG8gcXVhbmRvIG8gY29udGFpbmVyIHJlaW5pY2lhCiMgKHZpc3RvIGVtIDI4LzExLzIwMjYpOiBlc3RlIHNjcmlwdCByb2RhIG5vIGJvb3QgZG8gc2Vydmlkb3IgKGNyb24gQHJlYm9vdCkgZSBubyBmaW0gZG8gYmFja3VwIHNlbWFuYWwuCiMgU2VtIHNlZ3JlZG8gbmVzdGUgYXJxdWl2bzogYSBjaGF2ZSDDqSBsaWRhIGRlIGRlbnRybyBkbyBjb250YWluZXIgbmEgaG9yYS4Kc2V0IC11byBwaXBlZmFpbAoKU0VTU0FPPSIkezE6LWRkYTAyOTg2LTM4ODktNDZlOS05MDMzLTRkNDAzMzAyNzRmYX0iICAgIyBjcm0tYm90IChkb2NzL2RlcGxveS5tZCwgMi4xKQpVUkw9aHR0cDovLzEyNy4wLjAuMToyNzg1CgojIEVzcGVyYSBvIE9wZW5XQSByZXNwb25kZXIgKGF0w6kgNSBtaW51dG9zKS4KZm9yIF8gaW4gJChzZXEgMSA2MCk7IGRvCiAgY3VybCAtZnMgIiRVUkwvYXBpL2hlYWx0aCIgPi9kZXYvbnVsbCAyPiYxICYmIGJyZWFrCiAgc2xlZXAgNQpkb25lCgpLPSQoZG9ja2VyIGV4ZWMgb3BlbndhLWFwaSBjYXQgL2FwcC9kYXRhLy5hcGkta2V5IDI+L2Rldi9udWxsIHwgdHIgLWQgJ1s6c3BhY2U6XScpCmlmIFsgLXogIiRLIiBdOyB0aGVuCiAgZWNobyAiJChkYXRlICcrJUYgJVQnKSByZWxpZ2FyIHNlc3PDo286IGNoYXZlIGRvIE9wZW5XQSBuw6NvIGVuY29udHJhZGEiCiAgZXhpdCAxCmZpCkNPRElHTz0kKGN1cmwgLXMgLW8gL2Rldi9udWxsIC13ICIle2h0dHBfY29kZX0iIC1YIFBPU1QgLUggIlgtQVBJLUtleTogJEsiICIkVVJML2FwaS9zZXNzaW9ucy8kU0VTU0FPL3N0YXJ0IikKZWNobyAiJChkYXRlICcrJUYgJVQnKSByZWxpZ2FyIHNlc3PDo28gJFNFU1NBTzogSFRUUCAkQ09ESUdPIgo=' | base64 -d > /usr/local/bin/religar-sessao.sh && chmod 700 /usr/local/bin/religar-sessao.sh && echo ok-religar
```

```bash
echo 'IyEvdXNyL2Jpbi9lbnYgYmFzaAojIEJhY2t1cCBkYSBzZXNzw6NvIGRvIFdoYXRzQXBwICh2b2x1bWUgZG8gT3BlbldBKSBuYSBWUFMuIFJvZGEgcGVsbyBjcm9uIChkb21pbmdvLCAzaCkgZSBndWFyZGEgb3MgOCDDumx0aW1vcy4KIyBPIE9wZW5XQSBmaWNhIHBhcmFkbyBhbGd1bnMgc2VndW5kb3MgZHVyYW50ZSBhIGPDs3BpYSwgcGFyYSBvIGFycXVpdm8gc2FpciBjb25zaXN0ZW50ZS4KIyBJbnN0YWxhw6fDo28gZSByZXN0YXVyYcOnw6NvOiBkb2NzL2RlcGxveS5tZCwgc2XDp8OjbyAiMi4xIENvbW8gYSBWUFMgZm9pIG1vbnRhZGEiLgpzZXQgLWV1byBwaXBlZmFpbAoKUEFTVEE9L3Jvb3QvYmFja3VwcwpWT0xVTUU9b3BlbndhX29wZW53YS1kYXRhCkNPTVBPU0VfRElSPS9vcHQvb3BlbndhCk1BTlRFUj04Cgpta2RpciAtcCAiJFBBU1RBIgpjaG1vZCA3MDAgIiRQQVNUQSIKQVJRVUlWTz0iJFBBU1RBL29wZW53YS0kKGRhdGUgKyVGLSVIJU0pLnRhci5neiIKCmNkICIkQ09NUE9TRV9ESVIiCmRvY2tlciBjb21wb3NlIHN0b3AKIyBSZWxpZ2EgbyBPcGVuV0EgZSBhIHNlc3PDo28gZG8gV2hhdHNBcHAgbWVzbW8gc2UgYSBjw7NwaWEgZmFsaGFyIChvIE9wZW5XQSBuw6NvIHJlbGlnYSBhIHNlc3PDo28gc296aW5obykuCnRyYXAgJ2RvY2tlciBjb21wb3NlIHN0YXJ0ID4vZGV2L251bGw7IC91c3IvbG9jYWwvYmluL3JlbGlnYXItc2Vzc2FvLnNoJyBFWElUCiMgQ8OzcGlhIGNvbSBvIHRhciBkbyBwcsOzcHJpbyBzZXJ2aWRvciwgZGlyZXRvIGRhIHBhc3RhIGRvIHZvbHVtZS4gRmljYSBkZSBmb3JhIHPDsyBvIENBQ0hFIGRvIG5hdmVnYWRvciBkbyBXaGF0c0FwcAojIChyZWNyaWFkbyBzb3ppbmhvKTogYSBzZXNzw6NvIChJbmRleGVkREIsIExvY2FsIFN0b3JhZ2UsIGNvb2tpZXMpIGNvbnRpbnVhIGludGVpcmEgbm8gYmFja3VwLgpPUklHRU09JChkb2NrZXIgdm9sdW1lIGluc3BlY3QgLWYgJ3t7Lk1vdW50cG9pbnR9fScgIiRWT0xVTUUiKQp0YXIgY3pmICIkQVJRVUlWTyIgLUMgIiRPUklHRU0iIFwKICAtLWV4Y2x1ZGU9J0NhY2hlJyAtLWV4Y2x1ZGU9J0NvZGUgQ2FjaGUnIC0tZXhjbHVkZT0nR1BVQ2FjaGUnIC0tZXhjbHVkZT0nR3JTaGFkZXJDYWNoZScgXAogIC0tZXhjbHVkZT0nRGF3bkNhY2hlJyAtLWV4Y2x1ZGU9J0Rhd25XZWJHUFVDYWNoZScgLS1leGNsdWRlPSdEYXduR3JhcGhpdGVDYWNoZScgLS1leGNsdWRlPSdTaGFkZXJDYWNoZScgXAogIC0tZXhjbHVkZT0nQ2FjaGVTdG9yYWdlJyAtLWV4Y2x1ZGU9J1NjcmlwdENhY2hlJyAuCiMgQXRlbsOnw6NvOiBuw6NvIGV4Y2x1aXIgKi5sb2c6IG8gYmFuY28gZGEgc2Vzc8OjbyAoTGV2ZWxEQiBkbyBJbmRleGVkREIvTG9jYWwgU3RvcmFnZSkgZ3JhdmEgZW0gYXJxdWl2b3MgMDAwTk5OLmxvZy4KY2htb2QgNjAwICIkQVJRVUlWTyIKCiMgTWFudMOpbSBzw7Mgb3MgJE1BTlRFUiBtYWlzIHJlY2VudGVzLgpscyAtMXQgIiRQQVNUQSIvb3BlbndhLSoudGFyLmd6IHwgdGFpbCAtbiArJCgoTUFOVEVSICsgMSkpIHwgeGFyZ3MgLXIgcm0gLWYKZWNobyAiJChkYXRlICcrJUYgJVQnKSBiYWNrdXAgb2s6ICRBUlFVSVZPICgkKGR1IC1oICIkQVJRVUlWTyIgfCBjdXQgLWYxKSkiCg==' | base64 -d > /usr/local/bin/backup-openwa.sh && chmod 700 /usr/local/bin/backup-openwa.sh && echo ok-backup
```

```bash
rm -f /etc/cron.d/backup-openwa && printf '@reboot root sleep 30 && /usr/local/bin/religar-sessao.sh >> /var/log/religar-sessao.log 2>&1\n0 3 * * 0 root /usr/local/bin/backup-openwa.sh >> /var/log/backup-openwa.log 2>&1\n' > /etc/cron.d/openwa && chmod 644 /etc/cron.d/openwa && /usr/local/bin/religar-sessao.sh
```

O último mostra `religar sessão …: HTTP 2xx`, ou `HTTP 400` com "Session is already started" se a sessão já estava
ligada (conferido em 28/11/2026). Para levar uma cópia do backup ao
seu computador (rodar no **seu** terminal, não no servidor):

```bash
scp 'root@179.188.194.178:/root/backups/openwa-*.tar.gz' ~/
```

O arquivo contém a sessão do WhatsApp e a chave do OpenWA: guarde em lugar seguro.

**Restaurar** (servidor novo ou volume perdido, depois de subir o OpenWA como acima):

```bash
cd /opt/openwa && docker compose stop && docker run --rm -v openwa_openwa-data:/dados -v /root/backups:/backup alpine sh -c 'rm -rf /dados/* && tar xzf /backup/ARQUIVO.tar.gz -C /dados' && docker compose start
```

Troque `ARQUIVO` pelo nome do backup. A sessão volta conectada, sem ler o QR Code de novo (se o WhatsApp não
tiver desconectado o aparelho nesse meio tempo).

**Rota até a Vercel (06/12/2026).** A rede da Locaweb deixou de alcançar a faixa nova de IPs da Vercel (216.198.79.x e
64.29.17.x, para onde o domínio aponta); o webhook do OpenWA estourava o tempo. Contorno: o contêiner resolve o domínio
do CRM pelo IP antigo da Vercel, que continua atendendo o domínio, num arquivo à parte (o `docker-compose.yml` fica intacto):

```yaml
# /opt/openwa/docker-compose.override.yml
services:
  openwa-api:
    extra_hosts:
      - "www.letstouchbase.com.br:76.76.21.21"
```

Aplicar com `cd /opt/openwa && docker compose up -d` (recria o contêiner; confira a sessão no painel). Testar de dentro:
`docker exec openwa-api node -e 'fetch("https://www.letstouchbase.com.br/api/webhooks/whatsapp",{method:"POST",body:"{}"}).then(r=>console.log(r.status))'`
(esperado: 401). Quando a Locaweb corrigir a rota, apague o arquivo e rode `docker compose up -d` de novo.
O caminho inverso (CRM → OpenWA) é testado em `/api/diagnostico/openwa`.

---

## 3. CRM na Vercel

### 3.1 Projeto

1. Vercel → Add New → Project → importe `automotivors-stack/whatsappcrm`.
2. Framework: Next.js (detectado). Build `npm run build`, instalação `npm install` (padrões).
3. Node.js 22 (Settings → Build and Deployment → Node.js Version).
4. **Production Branch:** o branch que vai para produção. Hoje o trabalho está em `claude/lucid-ride-wde5o1`; o normal
   é juntar num `main` e usar `main` como produção.

### 3.2 Variáveis de ambiente (Settings → Environment Variables → Production)

Copie da homologação, trocando o banco:

| Variável | Valor de produção |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | os do banco **de produção** (etapa 1) |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` (área do cliente) |
| `BETTER_AUTH_URL` | endereço público do site, sem barra no fim |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | opcionais: login com o Google (redirecionamento `<BETTER_AUTH_URL>/api/auth/callback/google`) |
| `OPENWA_BASE_URL` | `https://openwa.seudominio.com.br` (sem barra no fim) |
| `OPENWA_API_KEY`, `OPENWA_SESSION_ID` | os da VPS |
| `OPENWA_WEBHOOK_SECRET` | um valor **novo** (`openssl rand -hex 32`), diferente do da homologação |
| `ADMIN_WHATSAPP_NUMBER` | seu WhatsApp pessoal (diferente do número do bot) |
| `CRM_USUARIO`, `CRM_SENHA` | login do painel; senha forte e diferente da homologação |
| `ANTHROPIC_API_KEY` | chave de produção |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | remetente com domínio verificado |
| `META_LUCRO_MENSAL` | opcional (padrão 25000) |
| `CRON_SECRET` | `openssl rand -hex 32`: libera a limpeza diária (seção 3.6) |
| `LIMPEZA_DIAS` | **vazio** (padrão 60 dias; mínimo 30) |
| `AGENTE_MODELO` | **vazio** (padrão `claude-sonnet-5-5`) |
| `AGENTE_TIMEOUT_MS`, `AGENTE_TENTATIVAS_EXTRAS`, `OPENWA_TIMEOUT_MS` | **vazios** (padrões feitos para a Vercel) |

Variável alterada só vale no próximo deploy (Deployments → Redeploy).

### 3.3 Tempo de execução (por que os padrões importam)

A rota do webhook responde 200 na hora e continua o trabalho (IA, resposta ao lead, aviso ao consultor) dentro do
limite de tempo da função: `maxDuration = 60` em `app/api/webhooks/whatsapp/route.js`. O pior caso com os padrões é
~55 s: IA 18 s × 2 tentativas, dois envios ao OpenWA de 8 s cada e o banco. Se a função passar do limite, a Vercel
encerra no meio e o lead fica sem resposta **e** sem alerta.

- Se o seu plano permitir mais tempo e você quiser dar mais folga à IA: aumente `maxDuration` na rota **e** os tempos
  juntos. `tests/orcamento.test.js` confere a conta; rode `npm test` antes do deploy.
- Nunca aumente só os tempos da IA sem aumentar o `maxDuration`.

### 3.4 Região das funções

Settings → Functions → Region: a mesma área do banco Turso (ex.: São Paulo com São Paulo). Também próxima da VPS do
OpenWA, se possível.

### 3.5 Domínio e proteção

1. Settings → Domains: adicione o domínio do CRM (ex.: `crm.seudominio.com.br`) e configure o DNS indicado.
2. **Deployment Protection:** os deploys de *preview* ficam atrás do login da Vercel, e o OpenWA não passa por ele.
   Por isso o webhook aponta **só** para o domínio de produção, nunca para uma URL de preview.
3. O painel fica protegido pelo `CRM_USUARIO`/`CRM_SENHA` (o `proxy.js`); o webhook, pela assinatura HMAC.

Conferir: abra `https://crm.seudominio.com.br/dashboard`. O navegador pede usuário e senha, e o painel abre vazio.

### 3.6 Rotinas diárias (Cron da Vercel) e limpeza automática (2 meses)

`vercel.json` tem duas rotinas, as duas protegidas pelo mesmo `CRON_SECRET` (sem ele, respondem 503 e nada acontece):

- `/api/cron/lembrete-contatos`, 11:00 UTC (8h em Brasília; no plano Hobby a Vercel dispara em algum minuto dessa
  hora): manda no WhatsApp do consultor (`ADMIN_WHATSAPP_NUMBER`) os contatos atrasados e os de hoje. Sem nada, não manda.
- `/api/cron/limpeza`, descrita abaixo.

Limpeza automática (2 meses):

`vercel.json` agenda `GET /api/cron/limpeza` todo dia às 06:17 UTC (03:17 em Brasília). A rota só roda com
`Authorization: Bearer <CRON_SECRET>`, que a Vercel manda sozinha quando a variável existe; sem ela, responde 503 e
nada é apagado. Apaga, depois de `LIMPEZA_DIAS` (60) sem movimento (regras aprovadas pelo consultor em 29/11/2026):

- cards marcados como **perdidos** há mais de 60 dias (com agenda, interações e o diagnóstico aprovado);
- **diagnósticos recusados** (NÃO do consultor);
- **contas recusadas** da área do cliente (com sessões e logins);
- **conversas de quem nunca virou card**: mensagens e contato, sem pendência aberta e sem mensagem nos últimos 60 dias.

Cards ativos no Kanban nunca são apagados. Para ver o que sairia sem apagar nada: `npm run limpeza` (com o `.env`
apontando para o banco); o log da Vercel (Logs → `/api/cron/limpeza`) mostra só as contagens.

---

## 4. Ligar o webhook de produção

Da sua máquina, com o `.env` apontando para o OpenWA de produção e o `OPENWA_WEBHOOK_SECRET` **igual** ao da Vercel:

```bash
npm run verificar -- webhook https://crm.seudominio.com.br
```

Conferir: `✅ Webhook cadastrado ... evento message.received`. Se houver um webhook antigo (da homologação ou de um
túnel) na mesma sessão do OpenWA, remova-o no painel do OpenWA, senão os eventos vão para os dois lugares.

---

## 5. Teste de fumaça em produção

Com um celular de teste (nem o do bot, nem o seu):

1. Mande "Oi" ao número do bot → resposta em poucos segundos.
2. Complete o diagnóstico → mensagem de encerramento ao lead e o resumo "🔔" no seu WhatsApp.
3. Responda SIM → card em "Contato Recebido" no Kanban.
4. Mova o card para "Interessado" e descarte-o se não for um lead real: **não há botão de excluir**, então use um nome
   que deixe claro que é teste (ex.: "TESTE produção") para identificar depois.

Logs: Vercel → Deployments → (deploy) → Logs. Linhas `[webhook]`, `[agente]`, `[aprovacao]`, `[comunicacao]`. Os logs
nunca mostram telefone completo nem conteúdo de mensagem.

---

## 6. Go-live

1. **Aquecimento do número:** o OpenWA usa o WhatsApp Web, não a API oficial da Meta. Volume alto e repentino (tráfego
   pago, envios em sequência) aumenta o risco de bloqueio do número. Comece com poucas conversas por dia e aumente aos
   poucos. Para escala, planeje a migração para a WhatsApp Cloud API oficial (exige trocar a camada de envio e o webhook).
2. **LGPD:** a política de privacidade deve informar que a conversa (inclusive CPF/CNPJ) é processada por IA (Anthropic)
   para qualificação. Não há comando de descadastro ("SAIR"); trate pedidos manualmente até existir um.
3. **Primeiros dias:** acompanhe a faixa "🔔 diagnósticos aguardando aprovação" e os alertas "⚠️ Alerta Operacional"
   no seu WhatsApp. Ajustes no tom da IA ficam em `services/aiDiagnosticService.js` (prompt).

## Checklist

| Etapa | Feito |
|---|---|
| 1. Banco de produção criado e migrado (contatos 0, oportunidades 0) | ☐ |
| 2. OpenWA na VPS com HTTPS, `RESOLVE_LID_TO_PHONE=true`, sessão conectada, `verificar -- whatsapp` ✅ | ☐ |
| 3. Projeto na Vercel, variáveis de produção, Node 22, região, domínio | ☐ |
| 4. Webhook cadastrado no domínio de produção (sem webhook antigo) | ☐ |
| 5. Teste de fumaça: resposta, resumo, SIM, card | ☐ |
| 6. Aquecimento planejado, política de privacidade atualizada | ☐ |

## Situação atual (30/11/2026)

- Projeto na Vercel: `alexandre-theofilo/whatsappcrm` (plano Hobby), ligado ao GitHub `automotivors-stack/whatsappcrm`.
- **Produção sai da `main`.** O branch de trabalho (`claude/lucid-ride-wde5o1`) gera só prévias; mudança vai para a
  `main` por PR aprovado pelo consultor. Endereço de produção: **https://www.letstouchbase.com.br** (registro.br, DNS do
  registro.br em modo avançado: `A @ → 216.198.79.1`, `CNAME www → …vercel-dns-017.com.`, `A openwa → 179.188.194.178`;
  sem `www` redireciona para `www`). `BETTER_AUTH_URL = https://www.letstouchbase.com.br`. O `.vercel.app` continua
  abrindo, mas o login da área do cliente só funciona no domínio.
- Proteção de acesso: **Standard Protection** (nome atual de "só as prévias"): o `.vercel.app` de produção abre sem
  login da Vercel, as prévias pedem login. Conferido em janela anônima.
- Banco: Turso pela integração da Vercel (`lets-touch-base-prod`, região `iad1`; prefixo `TURSO_DATABASE`, só
  Production). Migrações aplicadas no build de produção.
- Variáveis em Production: `TURSO_DATABASE_URL`, `TURSO_DATABASE_TURSO_AUTH_TOKEN`, `CRM_USUARIO`, `CRM_SENHA`,
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `OPENWA_BASE_URL`, `OPENWA_API_KEY`, `OPENWA_SESSION_ID`,
  `OPENWA_WEBHOOK_SECRET`, `ADMIN_WHATSAPP_NUMBER` (5511932074177), `PILOTO_ATIVO=false`, `ANTHROPIC_API_KEY`.
  `CRON_SECRET` (rotinas diárias, seção 3.6). `OPENWA_BASE_URL = https://openwa.letstouchbase.com.br`.
  Faltam: `RESEND_*` (e-mail) e, opcional, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`.
- WhatsApp: OpenWA na VPS da Locaweb (seção 2.1), sessão `crm-bot` conectada, webhook ativo.
- 29/11/2026: `ANTHROPIC_API_KEY` trocada; segredo do webhook trocado (o antigo apareceu em prints); VPS reiniciada
  uma vez; backup semanal e religar a sessão instalados (seção 2.1).
- 29/11/2026: webhook com `message.sent`; `MESSAGE_RETENTION_DAYS=60` no OpenWA; `CRON_SECRET` na Vercel; teto de
  US$ 20/mês no painel da Anthropic.
- 30/11/2026: SSH só com chave + fail2ban; painel do OpenWA no domínio próprio com senha nas telas; webhook e
  `OPENWA_BASE_URL` no domínio; `sslip.io` desligado.
- 30/11/2026: atualizações automáticas de segurança na VPS; backup semanal copiado para o computador do consultor.
- 30/11/2026: backup diário do banco Turso na VPS (token somente leitura), copiado junto para o computador do consultor.
- Pendências: plano Pro da Vercel antes do uso comercial (os termos do Hobby não permitem); Resend; refazer a jornada
  completa da IA até o card com outro número.

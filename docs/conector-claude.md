# Conector do Claude (Claude Duet, claude.ai, Claude Desktop)

Desde 14/12/2026 o CRM tem um servidor MCP em `https://www.letstouchbase.com.br/api/mcp`. Com ele, o assistente do
consultor lê e edita o CRM pelas mesmas regras do Kanban (`lib/conectorClaude.js`).

## O que ele faz

| Ferramenta | O que faz |
|---|---|
| `listar_cards` | Lista os cards (filtros: fase, fornecedor, busca, perdidos) |
| `ver_card` | Dossiê completo de um card (dados, conversa, interações, contatos, compromissos) |
| `agenda_de_contatos` | Próximos contatos atrasados e do dia (ou dos próximos dias) |
| `metricas` | Números do dashboard |
| `conversas_e_pendencias` | Resumos guardados pelo RESUMO e diagnósticos aguardando |
| `criar_card` | Cria um card e, se pedido, coloca na fase certa |
| `importar_cards` | Cria até 200 cards de uma vez (telefone repetido fica de fora; hora que já passou vira a próxima hora cheia) |
| `mover_card` | Muda a fase, o próximo contato ou o fornecedor |
| `editar_card` | Edita empresa, telefone de contato, e-mail e respostas do diagnóstico |
| `registrar_contato` | Registra um contato feito e a data do próximo |
| `agendar_compromisso` | Cria um compromisso na agenda do card |

Fica de fora, só pela tela e com o consultor: apagar dados de cliente (LGPD), marcar perdido, enviar WhatsApp ou e-mail,
aprovar diagnósticos, mudar o modo do bot e mexer na precificação. Nenhuma ferramenta envia mensagem a cliente.

## Como ligar (uma vez)

1. **Gerar a chave** (no computador, ou no terminal da VPS):
   ```bash
   openssl rand -hex 32
   ```
   Copie o resultado. Não mande para ninguém.
2. **Vercel** → projeto `whatsappcrm` → Settings → Environment Variables → `CONECTOR_CLAUDE_CHAVE` = a chave
   (marque **Sensitive**, ambiente Production) → Save → Redeploy.
3. **claude.ai** → Configurações → Conectores → **Adicionar conector personalizado**:
   - Nome: `CRM Let's Touch Base`
   - URL: `https://www.letstouchbase.com.br/api/mcp`
   - Login: **API key** (ou "Request headers" → `Authorization`, enviar como `Authorization: Bearer`) e cole a chave.
4. O conector aparece no claude.ai, no Claude Desktop, no celular e no Claude Duet (que usa os apps conectados da conta).

## Segurança

- A chave só abre `/api/mcp`; em qualquer outra rota dá 403 (`proxy.js`). Chave errada conta no bloqueio de 10
  tentativas por IP. Sem a variável (ou com menos de 32 caracteres), o conector fica fechado.
- Vazou ou quer cortar o acesso: troque `CONECTOR_CLAUDE_CHAVE` na Vercel (Redeploy) e atualize no conector.
- O assistente pode agir sozinho em tarefas agendadas: as regras do CRM continuam valendo (próximo contato futuro para
  mudar de fase, fornecedor a partir de "Operando", 409 para telefone com card).

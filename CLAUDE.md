# Let's Touch Base — CRM com IA e WhatsApp

**Let's Touch Base.** · Intelligent Sales Workspace. CRM comercial com IA conversacional e governança humana para uma
consultoria de meios de pagamento: a IA qualifica o lead no WhatsApp, o consultor aprova (SIM/NÃO), o card entra no
Kanban, o consultor precifica (Pushin Pay / Kluubpay), envia propostas e acompanha a operação no dashboard.
Interface e mensagens 100% em português do Brasil.

## Marca (fonte de verdade visual)

Manual: `docs/marca/manual-de-marca.md` (transcrição) e `docs/marca/lets-touch-base-manual-de-marca-v1.0.pdf` (original).
**Leia o manual antes de qualquer mudança de interface ou texto voltado ao cliente.** Resumo:

- Versão 1.0 **conceitual**, ainda em homologação; o logotipo não tem arquivo vetorial final (não desenhar um por conta própria).
- Arte conceitual: `docs/marca/arte-conceitual-v1.0.webp` (só referência estética; ver as divergências anotadas no fim de
  `docs/marca/manual-de-marca.md`; nunca copiar números ou nomes do mockup).
- Paleta: Midnight Navy `#0B1F44` (marca, títulos, navegação) · Electric Blue `#2563EB` (ação primária, links, foco) ·
  Growth Green `#22C55E` (sucesso, operação saudável) · AI Purple `#7C3AED` (IA e insights) · Slate `#94A3B8`
  (texto auxiliar, bordas) · Cloud White `#F8FAFC` (fundo). Verde nunca é ação primária; vermelho/âmbar só para
  risco, falha ou atenção.
- Tipografia Inter (alternativa Manrope), escala 32/40 · 24/32 · 18/26 · 14/22 · 12/18; grid de 8 px; raios 8 (inputs),
  12 (cards), 16 (painéis); WCAG 2.2 AA.
- Conteúdo gerado por IA em roxo e sinalizado; estados (pendente/aprovado/recusado, risco) nunca só por cor.
- Tom: consultivo, claro, assertivo e cordial. Nunca prometer resultado garantido, zero erros ou fim de chargeback.
- Nomes de módulos (Touch Intelligence, Pipeline, Connect, Pricing, Insights, Radar) são **proposta**, não marca registrada.
- A identidade **ainda não foi aplicada** à UI. O manual (seção 08) exige diagnóstico e plano aprovado antes de mudar
  a interface; tokens semânticos em vez de cores soltas.

## Stack e comandos

Next.js 16 (App Router, JS) · React 19 · Tailwind 4 · Turso/libSQL (`@libsql/client`) · OpenWA (WhatsApp) ·
Resend (e-mail) · Anthropic (`@anthropic-ai/sdk`, IA do diagnóstico). Gerenciador: npm.

- `npm run dev` / `npm run build` / `npm start`
- `npm test` — suíte completa (node:test, `tests/*.test.mjs` e `tests/*.test.js`). Rodar antes de dizer que terminou.
- `npm run test:negocio` — os 5 cenários de homologação (`tests/regrasNegocio.test.js`)
- `npm run db:migrate` — migrações versionadas em `lib/db.js` (`MIGRACOES`); no build de produção da Vercel elas rodam
  sozinhas (`scripts/migrarNoBuild.mjs`, antes do `next build`)
- `npm run seed` — massa de exemplo; só apaga/recria registros `[EXEMPLO]` (telefones `5500900…`); remoto exige `--confirmar-remoto`
- `npm run verificar -- <ambiente|banco|whatsapp|email <destino>|ia|webhook <url>>` — testa os serviços reais
- Variáveis: `.env.example`. Scripts leem `.env` e `.env.local` (o `.env.local` prevalece; variáveis do terminal valem mais).
- Homologação com serviços reais: `docs/roteiro-homologacao.md`. API: `docs/api-leads.md`.
- Produção: CRM na **Vercel**, OpenWA em VPS, Turso de produção separado — `docs/deploy.md`. A rota do webhook tem
  `maxDuration = 60`; os tempos da IA e do OpenWA (`configAgente`, `timeoutOpenWA`) cabem nisso e
  `tests/orcamento.test.js` confere. Mudou um, ajuste o outro.

## Mapa do código

- `app/api/webhooks/whatsapp` → `services/webhookOpenwa.js` (assinatura HMAC) → `services/processarMensagem.js`
- `services/aiDiagnosticService.js` (IA, saída estruturada) · `services/agente.js` (ponto de entrada)
- `services/aprovacao.js` (pendências, SIM/NÃO, `decidirPendencia`) · `app/api/aprovacoes` (fallback no painel)
- `services/leads.js` + `app/api/leads` (Kanban, dossiê, interações) · `lib/kanban.js` (12 fases: 10 do funil, com "Contato feito", "Contato D3" e "Contato D4" entre "Contato Recebido" e
  "Interessado" desde 14/12/2026, + "Pipeline futuro"
  e "Sem perfil", fora do funil; o Dashboard conta esses cards até `fase_ao_sair`; "Sem perfil" sai na limpeza após 60 dias)
- Próximo contato (29/11/2026, migração 13): `lib/proximoContato.js` (marcador verde/amarelo/vermelho/cinza com texto, ordem
  por urgência na fase), `components/MarcadorContato.jsx`, `components/DefinirProximoContato.jsx` (janela ao arrastar).
  Capa do card: empresa, contato, telefone, e-mail, próximo contato, transações/dia e fornecedor (`tests/proximoContato.test.js`)
- Contatos do card: `services/contatosRegistrados.js` + `/api/leads/[id]/contatos` + `components/HistoricoContatos.jsx`
  ("✔ Registrar contato": canal, anotação, próximo contato obrigatório; histórico interno, nunca na área do cliente).
  `components/CedulaContatos.jsx`: cédula sob o "+ Novo cliente" (hoje e atrasados), fechada numa linha e aberta como menu.
  `services/lembreteContatos.js` + `/api/cron/lembrete-contatos`: aviso no WhatsApp do consultor às 8h (Cron da Vercel,
  `CRON_SECRET`, `lib/cron.js`); sem nada para o dia, não manda (`tests/contatosRegistrados.test.js`)
- Telefone na ficha (14/12/2026): abaixo do nome, com botão "📋 Copiar" (`components/CopiarTelefone.jsx`, copia `+55…` por
  `telefoneParaCopiar` em `lib/telefone.js`) para o contato manual pelo WhatsApp do celular (`tests/copiarTelefone.test.js`)
- Kanban (30/11/2026): títulos das fases fixos no topo ao rolar (faixa `sticky` com rolagem lateral sincronizada); busca por
  nome, contato, e-mail, documento ou telefone (`lib/buscaCards.js`); editar dados do card pelo ✏️ da capa ou "Editar dados"
  da ficha (`services/editarCard.js` + `PATCH /api/leads/[id]/dados` + `components/EditarDadosCard.jsx`; o telefone editado
  é o de contato, `whatsapp_contato`; a conversa do bot segue no `phone_number`) (`tests/editarBusca.test.js`)
- Woovi (30/11/2026; desde 17/12/2026 aparece como **"Outros"** em todo o CRM, migração 16 converteu os cards): terceiro
  parceiro (`WOOVI` em `lib/custosParceiros.js`, valor `"Outros"`, custo R$ 0,10 por transação, venda ou saque).
  `lib/lucroOperacao.js`: lucro calculado = (preço por transação da precificação − custo) × (vendas + saques do mês; migração
  14: `vendas_mes`, `saques_mes`, lançados no bloco "Operação"). Dashboard mostra ao lado do lucro lançado, sem entrar na
  meta (`tests/lucroWoovi.test.js`)
- `lib/custosParceiros.js` (tabelas de custo) · `lib/precificacao.js` (spread) · `lib/proposta.js` (texto ao cliente)
- `services/comunicacao.js` + `app/api/whatsapp/send`, `app/api/email/send` (disparos)
- `services/dashboard.js` + `app/api/dashboard/metrics` · `app/(crm)/kanban`, `app/(crm)/dashboard`, `components/`
- `lib/piloto.js` — modo piloto (`PILOTO_ATIVO`, desligado por padrão): contato novo só entra com a frase do site
  ("Quero um diagnóstico") ou na lista `PILOTO_NUMEROS_TESTE`; o resto é ignorado sem gravar nada (`tests/piloto.test.js`)
- Modo "só abordagem" (08/12/2026, `BOT_SO_ABORDAGEM`, ligado por padrão; `false` desliga): enquanto o consultor
  refaz o roteiro, todo contato não pausado (inclusive do site) recebe só `MENSAGEM_BOAS_VINDAS`, uma vez; o bot
  pausa o contato e avisa o consultor. Sem IA, sem diagnóstico (`abordarEPassar` em `services/processarMensagem.js`,
  `tests/soAbordagem.test.js`)
- Análise da conversa do consultor (08/12/2026): a IA não conversa com o cliente; o consultor conversa e a IA só lê com ordem
  dele. `services/analiseConversa.js` + `/api/cron/conversas-paradas` (a cada 5 min, Vercel Pro): conversa parada há
  `CONVERSA_PARADA_MIN` (60) com mensagem do consultor, sem card e sem IGNORAR → pergunta no WhatsApp do consultor com o
  final do telefone como código: RESUMO (ou "sim") guarda o resumo em `conversas_analise` (migração 15); CARD (ou "sim card")
  cria o card em "Contato Recebido" pelo mesmo `decidirPendencia`; NÃO não lê nada; IGNORAR marca `contatos.analise_ignorar`.
  CARD/RESUMO + dígitos valem a qualquer hora. `message.sent` grava o que o consultor digita para qualquer contato (número
  novo nasce pausado), menos IGNORADO sem card (`tests/analiseConversa.test.js`, `tests/envioCelular.test.js`)
- `services/triagem.js` — quem chama sem vir do site recebe as boas-vindas fixas do "assistente virtual do Alexandre"
  (1 pessoal · 2 já é cliente/suporte · 3 meios de pagamento). 1 e 2 → bot pausado + aviso ao consultor; 3 → "vou fazer
  algumas perguntas…, pode ser?": sim → diagnóstico, não → consultor. Estado em `contatos.triagem` (migração 8); respostas
  óbvias lidas pelo servidor, texto livre classificado pela IA (`tests/triagem.test.js`)
- `lib/origemSite.js` — o servidor lê a mensagem do formulário da landing e grava `contatos.origem = 'site'` e
  `dados_site` (a primeira origem fica); a IA recebe `<formulario_site>` e não pergunta de novo; aviso e dossiê mostram a origem
- Área do cliente: `lib/auth.js` (Better Auth, e-mail e senha ou Google; tabelas `cliente_*`, migração 6) ·
  `app/(site)/entrar`, `cadastro`, `cliente` · `services/contasClientes.js` + `app/api/contas-clientes` (consultor libera,
  recusa e vincula ao card; banner "Contas de clientes" no Kanban). Toda conta nasce `pendente`; `status_acesso` e
  `oportunidade_id` nunca vêm do navegador. O cliente vê só a fase (texto de cliente) e as mensagens entregues; nunca custo,
  spread, margem, precificação, fornecedor ou dossiê (`tests/areaCliente.test.js`). Conta de cliente nunca abre o CRM
- `services/leadManual.js` + `POST /api/leads` + `components/NovoClienteManual.jsx`: cadastro manual de cliente que chegou por
  fora do WhatsApp (empresa, contato, e-mail, telefone, fases 1 e 2, observações; migração 9: `nome_contato`, `observacoes`,
  `origem_card`). Obrigatórios: empresa, contato e telefone; telefone com card ou pendência → 409 (`tests/leadManual.test.js`)
- `services/perdas.js` + `/api/leads/[id]/perda` + `components/MarcarPerdido.jsx` + `ListaPerdidos.jsx`: cliente perdido com
  motivos (`lib/motivosPerda.js`: outra empresa, cashout para outras chaves, conta reprovada, outros; "outros" exige
  justificativa). Sai do Kanban (lista "Perdidos"), guarda `fase_ao_perder`; reabrir volta à mesma fase (migração 10)
- Dashboard (`services/dashboard.js`): períodos mês atual, 60/90/120 dias e personalizado, no horário de Brasília;
  resumo por fase com "chegaram" e conversão da fase (chegaram nela ÷ chegaram na anterior; perdidos contam até a fase em
  que pararam) e painel de perdas por motivo. Perdidos ficam fora da carteira e da operação (`tests/perdas.test.js`)
- Link da proposta: `oportunidades.link_proposta` (migração 11), só http(s), editável no bloco "Proposta" da ficha
- Agenda do card (caminho simples, 29/11/2026): `lib/agenda.js` + `services/compromissos.js` + `components/AgendaCard.jsx`
  (migração 12, tabela `compromissos`). Consultor digita no horário de Brasília, guardamos em UTC; botão "Google Agenda"
  (link preenchido) e arquivo `.ics` (`/api/compromissos/[id]/ics`). Sem sincronização de volta (`tests/agenda.test.js`)
- E-mails da área do cliente (`lib/emailsCliente.js`): "Esqueci a senha" (`/esqueci-senha` → link do Better Auth →
  `/redefinir-senha`, 1 h, derruba as outras sessões) e "acesso liberado" (só na passagem para liberado). Ligam sozinhos com
  `RESEND_API_KEY` + `RESEND_FROM_EMAIL`; sem eles a tela oferece o WhatsApp (`tests/senha.test.js`)
- `services/contatosPausados.js` + `app/api/contatos-pausados` + `components/ContatosPausados.jsx`: lista no Kanban os contatos
  com a IA pausada (inclusive sem card, ex.: IA falhou no início) e o botão "Reativar IA" do consultor
  Desde 07/12/2026 a faixa aparece sempre e traz "Pausar ou reiniciar um número": pausar a IA de qualquer número digitado
  (família e amigos no WhatsApp do bot; sem cadastro, grava com e sem o nono dígito, `variantesTelefone` em `lib/telefone.js`)
  e reiniciar a conversa de número sem card (apaga histórico, triagem e diagnóstico; boas-vindas de novo). Com card ou
  diagnóstico aguardando, reiniciar dá 409 (`tests/contatosPausados.test.js`)
- `content/privacidade.js` + `app/(site)/privacidade`: Política de Privacidade **publicada** em 29/11/2026 (link no rodapé;
  revisão de advogado pendente). Controladora: Brooklyn Software House (`content/empresa.js`: razão social, CNPJ, endereço).
  `RASCUNHO = true` volta a fechá-la atrás da senha do painel. Mudou o que o sistema faz com dados → atualize o texto e
  `ATUALIZADA_EM` (`tests/acessoPublico.test.js` barra marcadores [preencher]/[confirmar] na versão publicada)
- `services/limpeza.js` + `app/api/cron/limpeza` + `vercel.json` (Cron diário, `CRON_SECRET`): limpeza de 60 dias aprovada em
  29/11/2026 (perdidos, diagnósticos e contas recusados, conversas sem card); cards ativos nunca saem; `npm run limpeza`
  simula (`tests/limpeza.test.js`). No OpenWA, `MESSAGE_RETENTION_DAYS=60` (`docs/deploy.md`, 2.1)
- `scripts/vps/backup-banco.py`: backup diário do banco Turso na VPS (token somente leitura, SQLite compactado, 14 cópias);
  instalação e restauração em `docs/deploy.md`, 2.1
- `scripts/vps/backup-openwa.sh` + `scripts/vps/religar-sessao.sh`: backup semanal da sessão do WhatsApp e religar a sessão no boot
  e depois do backup (o OpenWA não religa sozinho); instalação e restauração em `docs/deploy.md`, 2.1
- Revisão de segurança (29/11/2026): `lib/limitesIA.js` (mensagem cortada em 2.000 caracteres; 30 respostas da IA por contato
  por hora, depois pausa e avisa), bloqueio de 10 senhas erradas por IP em 15 min (`proxy.js`, em memória), cabeçalhos de
  segurança (`next.config.mjs`), `services/apagarCliente.js` + `components/ApagarDadosCliente.jsx` (LGPD: apaga tudo do
  card e do telefone, confirmando o nome da empresa) e no máximo 5 avisos de conta nova por hora (`tests/revisaoSeguranca.test.js`)
- SEO técnico (01/12/2026): `content/site.js` (`URL_SITE`, endereço oficial com www), `app/robots.js` e `app/sitemap.js`
  (públicos no `proxy.js`), canonical e Open Graph por página (`metadataBase` em `app/layout.jsx`), JSON-LD Organization e
  WebSite na home (só dados já visíveis no site), `X-Robots-Tag: noindex` no `*.vercel.app` (`next.config.mjs`)
  (`tests/seo.test.js`). Home: título, descrição e H1 "CRM para WhatsApp com IA" só com termos do que a plataforma entrega
  (fora: Business API, multiatendimento, grátis, melhor). Ícone e imagem de compartilhamento PROVISÓRIOS, só o nome em
  texto (`lib/imagensMarca.js`, `app/icon.js`, `app/apple-icon.js`, `app/opengraph-image.js`, `app/twitter-image.js`):
  trocar quando houver o logo oficial
- Falha da IA (02/12/2026): `lib/motivoFalhaIA.js` traduz o erro da Anthropic num motivo em português (chave, créditos, teto,
  modelo, instabilidade, tempo…), que vai no aviso de "instabilidade" ao consultor. `GET /api/diagnostico/ia` (atrás da senha
  do painel) faz uma chamada pequena e real à IA e mostra ✅ ou o motivo (`tests/motivoFalhaIA.test.js`)
- Caminho CRM → OpenWA (07/12/2026): `GET /api/diagnostico/openwa` (atrás da senha) testa da Vercel o `OPENWA_BASE_URL`
  (DNS e `/api/health`) e mostra o motivo exato (`lib/motivoRede.js`); o log do webhook inclui o código da causa do
  "fetch failed" (`tests/motivoRede.test.js`). A VPS da Locaweb não alcançava a faixa nova da Vercel (216.198.79.x e
  64.29.17.x): o OpenWA usa `extra_hosts` para 76.76.21.21 em `/opt/openwa/docker-compose.override.yml` (`docs/deploy.md`)
- `proxy.js` — usuário e senha (HTTP Basic) em tudo, menos a lista `ROTAS_PUBLICAS` (landing, privacidade, robots/sitemap, webhook, telas do cliente, `/api/auth/` e o cron);
  `tests/acessoPublico.test.js` mapeia todas as rotas e falha se algo novo abrir sem autenticação
- Jarvis (06/12/2026): `JARVIS_CHAVE_LEITURA` no `proxy.js` (`ROTAS_JARVIS`): chave Bearer só de leitura para o
  assistente pessoal do consultor (Open WebUI). Só GET de `/api/leads`, `/api/leads/<id>` e `/api/dashboard/metrics`;
  qualquer escrita ou outra rota com a chave dá 403; chave errada conta no bloqueio por IP (`tests/jarvisLeitura.test.js`)
- Conector do Claude (14/12/2026): servidor MCP em `/api/mcp` (`app/api/mcp/route.js`, `@modelcontextprotocol/sdk`, sem sessão)
  com as ferramentas de `lib/conectorClaude.js` (listar/ver cards, agenda, métricas, conversas; criar, importar em lote,
  mover, editar, registrar contato, agendar). Chave `CONECTOR_CLAUDE_CHAVE` no `proxy.js`, só para essa rota. Usa as funções
  do Kanban (mesmas regras). Fora: apagar, marcar perdido, enviar mensagens, aprovar, modo do bot e precificação.
  Instalação: `docs/conector-claude.md` (`tests/conectorClaude.test.js`)
- Landing pública: `app/(site)/page.jsx` + `components/landing/` (hero WebGL em `tunel.js`, GSAP/ScrollTrigger,
  modo estático para `prefers-reduced-motion` e sem JS). Não lê banco nem dados do CRM. Plano: `docs/landing.md`
- `components/ui/works-wheel.jsx` (roda de cartões, usada no bloco de pilares): copiado de prompt externo, com um acréscimo
  nosso (modo controlado `progress`/`onRequest`: a rolagem da página gira a roda nos dois sentidos; e `cardMaxWidth`); não reformatar
- `components/ui/3d-testimonials.jsx` + `content/operacao.js`: frases da própria marca, sem pessoas nem resultados; depoimento
  de cliente só real e com autorização por escrito (nunca inventado)
- `components/ui/slide-confirm-button.jsx` + `components/landing/DeslizeCTA.jsx` (cores em `.ltb-deslize`): o arrasto abre a
  agenda do Google em nova aba (`AGENDA_URL` em `content/contato.js`, a mesma de todos os botões de agendar); nunca diz que agendou
- `components/landing/FormularioDiagnostico.jsx` + `content/diagnostico.js`: último bloco; monta a mensagem e abre o WhatsApp
  (`WHATSAPP_NUMERO` em `content/contato.js`). Não grava nada no site; nunca diz que enviou

## Regras de negócio (nunca quebrar; cada uma tem teste)

1. **Aprovação humana pré-CRM:** nenhum card nasce sem SIM do consultor (WhatsApp `ADMIN_WHATSAPP_NUMBER` ou botão no
   painel, mesma função `decidirPendencia`). Aviso que falha não perde o lead (fica no painel). Outras portas, todas decisão
   humana: o cadastro manual pelo próprio consultor no Kanban (`services/leadManual.js`, "+ Novo cliente"; o contato nasce
   com a IA pausada) e, desde 08/12/2026, o CARD do consultor no WhatsApp dele (`services/analiseConversa.js`).
   **Exceção (decisão do consultor, 20/12/2026):** o formulário do site alexandretheofilo.com.br cria o card direto em
   "Contato Recebido", sem o SIM (`services/leadSite.js`, `POST /api/webhooks/site` com a `SITE_LEADS_CHAVE`): quem
   preencheu pediu o contato. Próximo contato = agora + 1 hora, IA pausada, aviso imediato no WhatsApp do consultor
   (falha no aviso não perde o lead). Telefone que já tem card: só anota o pedido nas observações e puxa o contato.
2. **Transbordo humano:** contato `pausado_humano` nunca recebe resposta da IA; mensagem do cliente nunca reativa o bot.
   Só o consultor troca o modo (ficha). Falha da IA pausa o contato e alerta o consultor.
3. **Webhook:** assinatura HMAC obrigatória; descarta `fromMe` no `message.received`, grupos e status; deduplicação por
   `messageId` na mesma transação que grava a mensagem. `message.sent` (o consultor digitando no celular do bot, decidido
   em 29/11/2026) entra no histórico como `consultor` (desde 08/12/2026 também sem card, menos número IGNORADO sem card;
   número novo nasce pausado), eco da IA/painel descartado, nunca aciona a IA nem muda o modo de contato existente
   (`tests/envioCelular.test.js`).
4. **Fornecedor:** Operando e Operando dentro das expectativas exigem `fornecedor_operacao` (HTTP 400). Desde 30/11/2026
   (decisão do consultor) "Aprovado" aceita card sem fornecedor; a conversão do Dashboard continua contando "Aprovado".
   Trocar o fornecedor descarta a precificação.
5. **Sigilo comercial:** proposta ao cliente mostra só a taxa negociada; nunca custo base, spread ou margem. A IA nunca
   cita taxas, custos ou fornecedores.
6. **Tabelas de custo sem invenção:** só valores informados pelo consultor; o que faltar fica `null` ("custo não
   informado"). Mudou a tabela → nova `VERSAO_TABELA_CUSTOS`.
7. **Segurança:** SQL sempre parametrizado (só nomes de coluna de listas fixas no texto); escrita exige
   `Content-Type: application/json` (anti-CSRF); erros como `{ error }`; logs sem telefone completo nem conteúdo.
8. **Disparos:** chave de idempotência por rascunho (trocada sempre que o servidor responde); toda tentativa vai para
   `interacoes_cliente` (`sucesso`, `falha` ou `incerto`).

## Decisões já tomadas (não reabrir sem o consultor)

- Próximo contato (29/11/2026): **nenhum card muda de fase sem data e horário futuros** (exceto para "Sem perfil"); o
  cadastro manual exige a data; card do bot nasce sem data (cinza, "Definir contato"). Vermelho assim que passa do horário.

- Woovi (30/11/2026; nome "Outros" na tela desde 17/12/2026): parceiro com custo de **R$ 0,10 por transação** (venda e saque); o cliente paga um valor fixo por
  transação; o lucro calculado fica **ao lado** do lucro lançado à mão (piloto), e a meta continua usando o lançado.
- Grafia do parceiro no sistema: **Kluubpay** (não confirmada; o manual e mensagens usam "KlubbPay").
- Pushin Pay: cartão só **Visa e Mastercard**; fixo de **R$ 0,35 por parcela** (venda em Nx = 0,35 × N); crédito D+1
  e D+30 parcela a parcela; débito igual em D+1 e D+30.
- Diagnóstico (revisto em 28/11/2026): obrigatórios = nome/razão social, negócio, volume mensal, ticket médio, métodos de
  pagamento (Pix, Pix automático, cartão de crédito, boleto, saque em cripto). Secundários, perguntados uma vez:
  PJ ou PF, parceiro atual e taxas, limite por venda, limite de saque diário, integração (API ou nosso checkout), com as
  frases do consultor em `PERGUNTAS_SECUNDARIAS`. Documento, nº de transações, MED e saque para terceiros não são perguntados
  (só registrados se o lead contar; sem MED declarada o dashboard não tem teto de MED) (`DIAGNOSTICO_OBRIGATORIOS` muda); secundários ficam "Não informado / A apurar". Encerramento com texto fixo no código.
- Boas-vindas da triagem (29/11/2026): "assistente virtual do Alexandre, especialista em meios de pagamento da Pushin Pay".
  Texto fixo escolhido pelo consultor; a IA continua sem citar fornecedores (regra 5).
- IA: modelo padrão `claude-sonnet-5-5` (`AGENTE_MODELO`), esforço `low`, fallback do servidor em recusa.
- Lucro do mês é lançado pelo consultor (`lucro_real_mes`); não há cálculo automático (falta o mix de produtos) nem
  histórico mês a mês. Meta em `META_LUCRO_MENSAL` (padrão 25000). Teto de MED = taxa declarada no diagnóstico.

## Como trabalhar

- Mudanças pequenas, um commit por passo, mensagem em português. Branch de trabalho: `claude/lucid-ride-wde5o1`.
- Produção na Vercel (projeto `alexandre-theofilo/whatsappcrm`) sai da `main`; o branch de trabalho gera só prévias.
  Nada vai para a `main` sem PR aprovado e juntado pelo consultor.
- Migração publicada nunca é reescrita: correção vira migração nova; só acrescentar (nada destrutivo sem aprovação).
- Antes de dizer que terminou: `npm test` e `npm run build` passando; para UI, abrir no navegador (Playwright) e olhar.
- Valores comerciais (taxas, metas, limites) ficam em configuração; nunca inventar. Na dúvida sobre regra de negócio, perguntar.
- Dados de exemplo sempre marcados `[EXEMPLO]`; nunca apresentar como reais.

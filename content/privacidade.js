// Política de Privacidade, publicada em 29/11/2026 por decisão do consultor (revisão de advogado pendente; ajustes
// viram nova versão com nova data em ATUALIZADA_EM). O texto descreve o que o sistema de fato faz hoje: mudou o
// sistema (dados, fornecedores, prazos), atualize aqui. Página pública: "/privacidade" está em ROTAS_PUBLICAS (proxy.js).
// RASCUNHO = true volta a fechá-la atrás da senha do painel e mostra a faixa de rascunho.

import { EMPRESA } from "./empresa.js";

export const RASCUNHO = false;
export const ATUALIZADA_EM = "14/12/2026";

/** Cada seção: { titulo, paragrafos?: string[], itens?: string[] } */
export const SECOES = [
  {
    titulo: "1. Quem somos",
    paragrafos: [
      `Esta política explica como a ${EMPRESA.nome}, marca da ${EMPRESA.razaoSocial}, CNPJ ${EMPRESA.cnpj}, trata os dados pessoais de quem visita o site, conversa com a gente pelo WhatsApp ou usa a área do cliente. Para fins da Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD), a ${EMPRESA.razaoSocial} é a controladora desses dados.`,
      `Endereço: ${EMPRESA.endereco}. Contato do encarregado de dados (DPO): contato@alexandretheofilo.com.br.`,
    ],
  },
  {
    titulo: "2. Quais dados tratamos",
    paragrafos: ["Tratamos só o necessário para entender a sua operação e preparar uma proposta:"],
    itens: [
      "Formulário de diagnóstico do site: nome, empresa (opcional), prioridade e principal gargalo. O site não grava essas respostas: ele monta uma mensagem que você mesmo envia pelo WhatsApp.",
      "Conversa no WhatsApp: número de telefone, nome do perfil, as mensagens trocadas e os dados que você informar no diagnóstico, como tipo de pessoa (física ou jurídica), nome ou razão social, CPF ou CNPJ, descrição do negócio, onde opera hoje, volume e número de transações por mês, taxas atuais, taxa de MED/chargeback, limites pretendidos, necessidade de saque para terceiros, métodos de pagamento desejados, tipo de integração e, se quiser, e-mail.",
      "Área do cliente: nome, e-mail, telefone, nome da empresa e senha (guardada só de forma cifrada, nunca em texto). Se você entrar com o Google, recebemos do Google seu nome, e-mail e foto de perfil.",
      "Dados técnicos de acesso à área do cliente: endereço IP, navegador e data e hora do acesso, usados para manter a sessão e proteger contra tentativas de invasão.",
    ],
  },
  {
    titulo: "3. Para que usamos",
    itens: [
      "Fazer o diagnóstico da sua operação de pagamentos e preparar uma proposta comercial.",
      "Atender você pelo WhatsApp e por e-mail, inclusive para enviar propostas e acompanhar a operação.",
      "Dar acesso à área do cliente, onde você acompanha a etapa do seu atendimento e as mensagens que já recebeu.",
      "Garantir a segurança do sistema, como limitar tentativas de login.",
    ],
  },
  {
    titulo: "4. Uso de inteligência artificial",
    paragrafos: [
      "Quem conversa com você no WhatsApp é o nosso consultor. A primeira mensagem, de boas-vindas, é automática. Depois de uma conversa comercial, o consultor pode pedir a um assistente de inteligência artificial que leia a conversa e organize um resumo com os dados da sua operação, para registrar o atendimento no nosso sistema. Para isso, o conteúdo dessa conversa é processado pela Anthropic (fornecedora do modelo de IA Claude). A IA só lê a conversa quando o consultor pede; ela não conversa com você.",
      "Nenhuma decisão é tomada só pela IA: o consultor confere o resumo e decide se segue com o atendimento. A IA não informa taxas, preços ou aprovação de conta.",
      "O consultor também usa um assistente de IA da Anthropic para consultar e organizar o nosso sistema de atendimento (por exemplo, agenda de retornos e cadastro dos dados da sua operação). Esse assistente não envia mensagens a você e não apaga dados.",
    ],
  },
  {
    titulo: "5. Com quem compartilhamos",
    paragrafos: ["Não vendemos dados pessoais. Compartilhamos apenas com empresas que prestam serviços para nós, na medida necessária:"],
    itens: [
      "Vercel (hospedagem do site e do sistema) e Turso (banco de dados).",
      "Locaweb (servidor que mantém a conexão com o WhatsApp) e WhatsApp/Meta (entrega das mensagens).",
      "Anthropic (processamento da conversa pela IA, como descrito no item 4).",
      "Google, só se você escolher entrar com a conta Google.",
      "Resend (envio de e-mails), quando usamos e-mail para falar com você.",
      "Instituições de pagamento parceiras, só se você decidir seguir com a contratação, e apenas os dados necessários para a emissão da cobrança.",
      "Autoridades públicas, quando a lei exigir.",
    ],
  },
  {
    titulo: "6. Transferência internacional",
    paragrafos: [
      "Alguns desses fornecedores guardam ou processam dados fora do Brasil, principalmente nos Estados Unidos (hospedagem, banco de dados e IA). Nesses casos, adotamos as garantias previstas na LGPD para transferência internacional.",
    ],
  },
  {
    titulo: "7. Bases legais",
    paragrafos: [
      "Tratamos os dados com base em procedimentos preliminares a um contrato que você pediu (o diagnóstico e a proposta), no nosso legítimo interesse (segurança e melhoria do atendimento) e, quando for o caso, no seu consentimento.",
    ],
  },
  {
    titulo: "8. Por quanto tempo guardamos",
    paragrafos: [
      "Se o atendimento não seguir, apagamos ou anonimizamos os dados do diagnóstico e da conversa em até 2 meses. Se você se tornar cliente, guardamos os dados enquanto durar o relacionamento e por até 2 meses depois do fim, exceto o que a lei nos obrigar a manter por mais tempo.",
    ],
  },
  {
    titulo: "9. Seus direitos",
    paragrafos: ["Você pode, a qualquer momento, pedir:"],
    itens: [
      "confirmação de que tratamos seus dados e acesso a eles;",
      "correção de dados incompletos, inexatos ou desatualizados;",
      "anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;",
      "portabilidade e informação sobre com quem compartilhamos;",
      "eliminação dos dados tratados com base no consentimento e revogação desse consentimento;",
      "que não usemos mais seus dados para contato comercial.",
    ],
  },
  {
    titulo: "10. Como pedir",
    paragrafos: [
      "Para exercer seus direitos ou tirar dúvidas, fale com a gente pelo e-mail contato@alexandretheofilo.com.br ou pelo WhatsApp do site. Respondemos no prazo da LGPD. Você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).",
    ],
  },
  {
    titulo: "11. Cookies",
    paragrafos: [
      "O site não usa cookies de publicidade nem de análise de audiência. A área do cliente usa apenas cookies necessários para manter você conectado com segurança; sem eles, o login não funciona.",
    ],
  },
  {
    titulo: "12. Segurança",
    paragrafos: [
      "Usamos conexão cifrada (HTTPS), senhas guardadas de forma cifrada, acesso ao painel restrito à equipe e registros internos sem o telefone completo nem o conteúdo das mensagens. Nenhum sistema é 100% invulnerável; se houver um incidente que afete seus dados, avisaremos você e a ANPD como a lei determina.",
    ],
  },
  {
    titulo: "13. Mudanças nesta política",
    paragrafos: ["Podemos atualizar esta política. A data da última versão fica no início desta página."],
  },
];

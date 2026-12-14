// Conector do Claude (servidor MCP, Streamable HTTP sem sessão). A chave é conferida no proxy.js
// (CONECTOR_CLAUDE_CHAVE); as ferramentas e as regras ficam em lib/conectorClaude.js.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getDb } from "../../../lib/db.js";
import { FERRAMENTAS, executarFerramenta } from "../../../lib/conectorClaude.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function criarServidor(db) {
  const servidor = new McpServer(
    { name: "crm-lets-touch-base", version: "1.0.0" },
    {
      instructions:
        "CRM comercial da Let's Touch Base (consultoria de meios de pagamento). Datas em horário de Brasília, formato AAAA-MM-DDTHH:MM. " +
        "Para mudar um card de fase, defina o próximo contato (data futura). Este conector não envia mensagens, não apaga dados e não marca clientes como perdidos.",
    },
  );
  for (const f of FERRAMENTAS) {
    servidor.registerTool(
      f.nome,
      {
        title: f.titulo,
        description: f.descricao,
        inputSchema: f.entrada,
        annotations: { title: f.titulo, readOnlyHint: f.leitura, destructiveHint: false, idempotentHint: f.leitura, openWorldHint: false },
      },
      async (args) => executarFerramenta(db, f.nome, args),
    );
  }
  return servidor;
}

async function atender(request) {
  const servidor = criarServidor(getDb());
  const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await servidor.connect(transporte);
  try {
    return await transporte.handleRequest(request);
  } finally {
    servidor.close().catch(() => {});
  }
}

export const POST = atender;
export const GET = atender;
export const DELETE = atender;

// Limpeza manual (a mesma do Cron diário). Uso:
//   npm run limpeza                       → só conta o que sairia (nada é apagado)
//   npm run limpeza -- --apagar           → apaga de verdade (banco local)
//   npm run limpeza -- --apagar --confirmar-remoto   → apaga no banco remoto (Turso)
import { getDb } from "../lib/db.js";
import { limparDadosAntigos } from "../services/limpeza.js";

const apagar = process.argv.includes("--apagar");
const remoto = !(process.env.TURSO_DATABASE_URL ?? "").startsWith("file:");
if (apagar && remoto && !process.argv.includes("--confirmar-remoto")) {
  console.error("Banco remoto detectado. Para apagar de verdade: npm run limpeza -- --apagar --confirmar-remoto");
  process.exit(1);
}
const r = await limparDadosAntigos(getDb(), { simular: !apagar });
console.log(`${r.simulado ? "Simulação (nada foi apagado)" : "Limpeza feita"}: ${r.total} registro(s) com mais de ${r.dias} dias sem movimento.`);
for (const [k, n] of Object.entries(r.itens)) if (n) console.log(`  ${k}: ${n}`);

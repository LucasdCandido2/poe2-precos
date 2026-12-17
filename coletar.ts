// Roda no GitHub Actions de hora em hora: baixa os preços do poe.ninja e grava um JSON por liga. Uso: node coletar.ts <pasta>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { coletar, interpretarLigas, URL_LIGAS, type Indice } from "./ninja.ts";

const pasta = process.argv[2] ?? "out";
const esperar = (ms: number) => new Promise(ok => setTimeout(ok, ms));
async function buscar(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": "poe2-precos (github actions, hourly)" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

mkdirSync(pasta, { recursive: true });
const ligas = interpretarLigas(await buscar(URL_LIGAS));
const indice: Indice = { versao: 1, ligas, arquivos: {} };
// A liga atual, a versão hardcore dela e a Standard vêm primeiro. Falhou a atual: erro, e o que já estava publicado continua no ar.
// As outras podem não ter dados (a hardcore às vezes não tem câmbio): ficam de fora do índice, e o app vai direto ao poe.ninja.
for (const liga of ligas.slice(0, 3)) {
  const arquivo = liga.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".json";
  const tabela = await coletar(liga, buscar, esperar).catch((e: Error) => {
    if (liga === ligas[0]) throw e;
    console.log(liga, "pulada:", e.message);
    return null;
  });
  if (!tabela) continue;
  writeFileSync(join(pasta, arquivo), JSON.stringify(tabela));
  indice.arquivos[liga] = arquivo;
  console.log(liga, Object.keys(tabela.moedas).length, "moedas,", Object.keys(tabela.unicos).length, "únicos");
}
writeFileSync(join(pasta, "indice.json"), JSON.stringify(indice, null, 1));

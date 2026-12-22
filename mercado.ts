// Roda no GitHub Actions depois do coletar.ts: soma as horas do câmbio oficial do jogo que faltam no mercado-<arquivo> publicado
// e regrava, um resumo por dia em 14 dias. Uso: node mercado.ts <pasta> <anterior>, com <anterior> a cópia do ramo precos que o
// workflow baixou. Falhou: não grava, e o publicado continua no ar.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { atualizarMercado, lerAnterior, nomesDe, URL_NOMES } from "./cambio.ts";
import type { Indice } from "./ninja.ts";

const pasta = process.argv[2] ?? "out";
const cabecalho = { "User-Agent": "poe2-precos (github actions, hourly)" };
const esperar = (ms: number) => new Promise(ok => setTimeout(ok, ms));
async function buscar(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: cabecalho, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// A primeira liga é a atual; o coletar.ts não grava o índice sem ela.
const indice = JSON.parse(readFileSync(join(pasta, "indice.json"), "utf8")) as Indice;
const liga = indice.ligas[0];
if (!indice.arquivos[liga]) throw new Error(`${liga} não está no indice.json`);
const arquivo = "mercado-" + indice.arquivos[liga];

// O anterior é o publicado no ramo precos, que o workflow já baixou (o raw do GitHub dava 404 passageiro e a coleta recomeçava
// das 48 horas). Sem o arquivo (primeira vez) ou ilegível: começa das últimas 48 horas.
const caminho = join(process.argv[3] ?? "anterior", arquivo);
const anterior = lerAnterior(caminho);
if (!anterior && existsSync(caminho)) console.log(arquivo, "publicado está ilegível: recomeça das últimas 48 horas");

const nomes = nomesDe(await buscar(URL_NOMES));
const cdn = async (url: string) => {
  await esperar(100);
  return buscar(url).catch((e: Error) => { console.log("câmbio parou:", e.message); throw e; });
};
const mercado = await atualizarMercado(anterior, liga, cdn, nomes, Date.now());
if (!mercado) console.log(liga, "nada novo; até", anterior && new Date(anterior.ate * 1000).toISOString());
else {
  writeFileSync(join(pasta, arquivo), JSON.stringify(mercado));
  console.log(liga, arquivo, mercado.dias.length, "dias, até", new Date(mercado.ate * 1000).toISOString());
}

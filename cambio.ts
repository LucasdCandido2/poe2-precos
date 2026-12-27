// Câmbio oficial do jogo (web.poecdn.com, público, sem login) resumido por dia. Arquivo sem dependências (só o node:fs): o
// coletor do GitHub (poe2-precos) usa uma cópia dele, como a do ninja.ts.
import { readFileSync } from "node:fs";

export const URL_CAMBIO = "https://web.poecdn.com/api/currency-exchange/poe2/"; // + hora unix UTC, múltiplo de 3600
export const URL_NOMES = "https://repoe-fork.github.io/poe2/base_items.min.json"; // id → { name }
// Os ids enganam: o Divine é o "ModValues", e o Exalted, o "AddModToRare".
export const EX = "Metadata/Items/Currency/CurrencyAddModToRare";
export const DV = "Metadata/Items/Currency/CurrencyModValues";
export const CH = "Metadata/Items/Currency/CurrencyRerollRare";

export type Moeda = "ex" | "dv" | "ch";
/** Por moeda: nome → { moeda: [quanto se pagou nela, unidades] }, com os lotes baratos pagos em divine, que o itens descarta. */
export type PorMoeda = Record<string, Partial<Record<Moeda, [number, number]>>>;
/** dia: "AAAA-MM-DD" em UTC. div: [ex, divine] trocados no par EX–DV; chaos: [ex, chaos] no par EX–CH; itens: nome → [valor em ex, unidades].
 *  moedas: só nos DIAS_MOEDA mais novos (a revenda, app/revenda.ts), para o arquivo não triplicar. horasMoedas: as horas somadas em
 *  moedas (o dia em que o coletor passou a guardá-las começou no meio). */
export interface DiaMercado { dia: string; horas: number; div: [number, number]; chaos: [number, number]; itens: Record<string, [number, number]>; moedas?: PorMoeda; horasMoedas?: number }
/** ate: a última hora somada (unix s, múltiplo de 3600). dias: do mais velho ao mais novo, até 14. */
export interface Mercado { versao: 1; liga: string; ate: number; dias: DiaMercado[] }
export type ResumoHora = Pick<DiaMercado, "div" | "chaos" | "itens"> & { moedas: PorMoeda };

const HORA = 3600, DIAS = 14, POR_VEZ = 48;
export const DIAS_MOEDA = 3;
type Solto = Record<string, unknown>;
const obj = (v: unknown): Solto => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Solto : {});
const lista = (v: unknown): Solto[] => (Array.isArray(v) ? v.map(obj) : []);
const texto = (v: unknown): v is string => typeof v === "string" && v !== "";
const numero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const par = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(n => numero(n) && n >= 0);
const somar = (a: [number, number], b: [number, number]): [number, number] => [a[0] + b[0], a[1] + b[1]];

export function nomesDe(baseItems: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(obj(baseItems)).map(([id, i]) => [id, obj(i).name]).filter((e): e is [string, string] => texto(e[1])));
}

/** Uma resposta do CDN: só os mercados da liga. O valor em ex sai pela taxa da mesma hora; sem ela, o que foi pago naquela moeda fica de fora. */
export function resumirHora(resposta: unknown, liga: string, nomes: Record<string, string>): ResumoHora {
  const pares: [string, number, string, number][] = [];
  for (const m of lista(obj(resposta).markets)) {
    const [a, b] = Array.isArray(m.market_pair) ? m.market_pair : [], vol = obj(m.volume_traded);
    if (m.league === liga && texto(a) && texto(b) && numero(vol[a]) && numero(vol[b]) && vol[a] > 0 && vol[b] > 0) pares.push([a, vol[a], b, vol[b]]);
  }
  const r: ResumoHora = { div: [0, 0], chaos: [0, 0], itens: {}, moedas: {} };
  // Taxas: só os pares com o exalted. Divine–chaos não entra; as duas já saem em ex.
  for (const [a, va, b, vb] of pares) {
    const [moeda, vm, vex] = a === EX ? [b, vb, va] : b === EX ? [a, va, vb] : ["", 0, 0];
    if (moeda === DV) r.div = somar(r.div, [vex, vm]);
    if (moeda === CH) r.chaos = somar(r.chaos, [vex, vm]);
  }
  const taxa: Record<string, number> = { [EX]: 1 };
  if (r.div[1]) taxa[DV] = r.div[0] / r.div[1];
  if (r.chaos[1]) taxa[CH] = r.chaos[0] / r.chaos[1];
  const MOEDAS = [EX, DV, CH], CHAVE: Record<string, Moeda> = { [EX]: "ex", [DV]: "dv", [CH]: "ch" };
  for (const [a, va, b, vb] of pares) {
    if (MOEDAS.includes(a) === MOEDAS.includes(b)) continue; // taxa, ou item por item
    const [item, un, moeda, vm] = MOEDAS.includes(b) ? [a, va, b, vb] : [b, vb, a, va];
    const nome = nomes[item];
    if (nome) { const k = CHAVE[moeda], p = (r.moedas[nome] ??= {}); p[k] = somar(p[k] ?? [0, 0], [vm, un]); }
    // 1 divine é a menor fração: o lote barato pago em divine sai muito acima do preço.
    if (!nome || !taxa[moeda] || (moeda === DV && vm / un < 1)) continue;
    r.itens[nome] = somar(r.itens[nome] ?? [0, 0], [vm * taxa[moeda], un]);
  }
  return r;
}

export const mercadoVazio = (liga: string): Mercado => ({ versao: 1, liga, ate: 0, dias: [] });

/** Soma a hora no dia UTC dela. Não mexe no anterior. */
export function somarHora(m: Mercado, hora: number, r: ResumoHora): Mercado {
  const dia = new Date(hora * 1000).toISOString().slice(0, 10);
  const velho = m.dias.find(d => d.dia === dia);
  const base: Omit<DiaMercado, "dia"> = velho ?? { horas: 0, div: [0, 0], chaos: [0, 0], itens: {} };
  const novo: DiaMercado = { dia, horas: base.horas + 1, div: somar(base.div, r.div), chaos: somar(base.chaos, r.chaos), itens: { ...base.itens } };
  // Casas fixas, não algarismos significativos: a soma é regravada toda hora, e 4 algarismos fariam 54320 + 3 voltar a 54320.
  for (const [nome, v] of Object.entries(r.itens)) {
    const [ex, un] = somar(novo.itens[nome] ?? [0, 0], v);
    novo.itens[nome] = [Math.round(ex * 1000) / 1000, un];
  }
  const moedas: PorMoeda = { ...base.moedas };
  for (const [nome, v] of Object.entries(r.moedas)) {
    const p = { ...moedas[nome] };
    for (const k of Object.keys(v) as Moeda[]) p[k] = somar(p[k] ?? [0, 0], v[k]!);
    moedas[nome] = p;
  }
  if (Object.keys(moedas).length) { novo.moedas = moedas; novo.horasMoedas = (base.horasMoedas ?? 0) + (Object.keys(r.moedas).length ? 1 : 0); }
  const dias = (velho ? m.dias.map(d => (d === velho ? novo : d)) : [...m.dias, novo]).slice(-DIAS);
  // Fora dos DIAS_MOEDA mais novos o dia perde o por moeda.
  return { ...m, ate: hora, dias: dias.map((d, i) => (i < dias.length - DIAS_MOEDA && d.moedas ? semMoedas(d) : d)) };
}

const semMoedas = ({ moedas: _, horasMoedas: __, ...d }: DiaMercado): DiaMercado => d;

/** null se não for um mercado; dia ou item estragado só some. */
export function interpretarMercado(json: unknown): Mercado | null {
  const m = obj(json);
  if (m.versao !== 1 || !texto(m.liga) || !numero(m.ate) || m.ate < 0 || m.ate % HORA !== 0 || !Array.isArray(m.dias)) return null;
  const dias = lista(m.dias).flatMap((d): DiaMercado[] => {
    const { dia, horas, div, chaos } = d;
    if (!texto(dia) || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || !numero(horas) || !Number.isInteger(horas) || horas < 1 || !par(div) || !par(chaos)) return [];
    const itens = Object.entries(obj(d.itens)).filter((e): e is [string, [number, number]] => par(e[1]) && e[1][0] > 0 && e[1][1] > 0);
    const moedas: PorMoeda = {};
    for (const [nome, v] of Object.entries(obj(d.moedas))) {
      const p = Object.fromEntries((["ex", "dv", "ch"] as const).flatMap(k => { const x = obj(v)[k]; return par(x) && x[0] > 0 && x[1] > 0 ? [[k, x]] : []; }));
      if (Object.keys(p).length) moedas[nome] = p;
    }
    const hm = d.horasMoedas, comHoras = numero(hm) && Number.isInteger(hm) && hm >= 1 ? { horasMoedas: hm } : {};
    return [{ dia, horas, div, chaos, itens: Object.fromEntries(itens), ...(Object.keys(moedas).length ? { moedas, ...comHoras } : {}) }];
  });
  return { versao: 1, liga: m.liga, ate: m.ate, dias: dias.slice(-DIAS) };
}

/** O texto publicado. JSON inválido ou cortado conta como sem anterior: a coleta recomeça das últimas 48 horas em vez de travar. */
export function lerMercado(texto: string): Mercado | null {
  try { return interpretarMercado(JSON.parse(texto)); } catch { return null; }
}

/** O anterior que o workflow baixou do ramo precos (arquivo local; o raw do GitHub dava 404 passageiro e a coleta recomeçava
 *  das 48 horas, revisão final). Sem o arquivo (primeira vez, liga nova) ou ilegível: null. Outro erro de disco lança, e o
 *  mercado.ts não grava: o workflow repõe o publicado. */
export function lerAnterior(caminho: string): Mercado | null {
  try { return lerMercado(readFileSync(caminho, "utf8")); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
}

/** Se o publicar repõe um mercado-*.json do ramo que esta rodada não gravou: o da liga que o poe.ninja ainda lista (ligas do
 *  indice.json), ou com dado novo nos últimos 14 dias. Liga antiga parada sai do ramo, e o ilegível também (o app e o
 *  mercado.ts já o tratam como ausente). */
export function manterPublicado(m: Mercado | null, ligas: readonly string[], agora: number): boolean {
  return m !== null && (ligas.includes(m.liga) || agora / 1000 - m.ate <= DIAS * 86_400);
}

/**
 * Baixa as horas fechadas que faltam, até 48 por vez, e soma. Sem anterior (ou de outra liga), começa 47 horas antes da última
 * fechada. Para na hora que ainda não fechou ou no primeiro erro, e guarda o que já somou. Nada novo: null.
 */
export async function atualizarMercado(anterior: Mercado | null, liga: string, buscar: (url: string) => Promise<unknown>, nomes: Record<string, string>, agora: number): Promise<Mercado | null> {
  const ultima = Math.floor(agora / (HORA * 1000)) * HORA - HORA;
  const inicial = anterior?.liga === liga && anterior.ate > 0 ? anterior : mercadoVazio(liga);
  const inicio = inicial.ate ? inicial.ate + HORA : ultima - (POR_VEZ - 1) * HORA;
  let m = inicial;
  for (let hora = inicio; hora <= ultima && hora < inicio + POR_VEZ * HORA; hora += HORA) {
    let resposta: unknown;
    try { resposta = await buscar(URL_CAMBIO + hora); } catch { break; }
    const proxima = obj(resposta).next_change_id;
    if (!numero(proxima) || proxima <= hora) break; // a hora ainda não fechou
    m = somarHora(m, hora, resumirHora(resposta, liga, nomes));
  }
  return m === inicial ? null : m;
}

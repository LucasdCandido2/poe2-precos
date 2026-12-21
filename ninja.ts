// Preço de mercado do poe.ninja numa tabela só, em exalted. Arquivo sem dependências: o coletor do GitHub (poe2-precos) usa uma cópia dele.
export interface Tabela {
  versao: 1;
  liga: string;
  quando: string; // ISO
  exPorDivine: number;
  moedas: Record<string, { ex: number; volume: number; codigo: string }>; // nome em inglês; codigo = o do site de trade ("alch")
  unicos: Record<string, { ex: number; anuncios: number }>; // "Nome|Base"
}
export interface Indice { versao: 1; ligas: string[]; arquivos: Record<string, string> } // ligas: todas; arquivos: só as coletadas

const API = "https://poe.ninja/poe2/api/economy/";
export const URL_LIGAS = API + "leagues";
// Forgemarks: as Sanguar (Resin, Thread, Oil) e os Bloodvials da liga; sem ele o cartão dizia "não tenho o preço" (21/12).
const CAMBIO = ["Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores", "Idols", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Forgemarks"];
const UNICOS = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueCharms", "UniqueJewels"];
const url = (caminho: string, liga: string, tipo: string) => `${API}${caminho}/overview?league=${encodeURIComponent(liga)}&type=${tipo}`;

type Solto = Record<string, unknown>;
const obj = (v: unknown): Solto => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Solto : {});
const lista = (v: unknown): Solto[] => (Array.isArray(v) ? v.map(obj) : []);
const positivo = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const texto = (v: unknown): v is string => typeof v === "string" && v !== "";
const contagem = (v: unknown): number => (positivo(v) ? v : 0);
const arredondar = (n: number) => Number(n.toPrecision(4));

/** cambio e unicos: as respostas cruas. Os preços do poe.ninja vêm em divine; aqui saem em exalted. */
export function montarTabela(liga: string, quando: string, cambio: unknown[], unicos: unknown[]): Tabela {
  const taxa = [...cambio, ...unicos].map(r => obj(obj(obj(r).core).rates).exalted).find(positivo);
  if (taxa === undefined) throw new Error("poe.ninja não disse quantos exalted vale um divine");
  const moedas = new Map<string, Tabela["moedas"][string]>();
  for (const r of cambio.map(obj)) {
    const nomes = new Map([...lista(obj(r.core).items), ...lista(r.items)].map(i => [i.id, i.name]));
    for (const l of lista(r.lines)) {
      const nome = nomes.get(l.id);
      if (texto(nome) && texto(l.id) && positivo(l.primaryValue)) moedas.set(nome, { ex: arredondar(l.primaryValue * taxa), volume: contagem(l.volumePrimaryValue), codigo: l.id });
    }
  }
  const achados = new Map<string, { ex: number; anuncios: number; corrompido: boolean }>();
  for (const l of unicos.flatMap(r => lista(obj(r).lines))) {
    if (!texto(l.name) || !texto(l.baseType) || !positivo(l.primaryValue)) continue;
    const novo = { ex: arredondar(l.primaryValue * taxa), anuncios: contagem(l.listingCount), corrompido: l.corrupted === true };
    const k = `${l.name}|${l.baseType}`, a = achados.get(k);
    // Repetido: vale o não corrompido; entre iguais, o que tem mais anúncios.
    if (!a || (a.corrompido && !novo.corrompido) || (a.corrompido === novo.corrompido && novo.anuncios > a.anuncios)) achados.set(k, novo);
  }
  return { versao: 1, liga, quando, exPorDivine: taxa, moedas: Object.fromEntries(moedas), unicos: Object.fromEntries([...achados].map(([k, { ex, anuncios }]) => [k, { ex, anuncios }])) };
}

/** null se não for uma tabela; linha estragada só some. */
export function interpretarTabela(json: unknown): Tabela | null {
  const t = obj(json);
  if (t.versao !== 1 || !texto(t.liga) || !texto(t.quando) || Number.isNaN(Date.parse(t.quando)) || !positivo(t.exPorDivine)) return null;
  const moedas = Object.entries(obj(t.moedas)).map(([k, v]) => [k, obj(v)] as const).filter(([, v]) => positivo(v.ex) && texto(v.codigo));
  const unicos = Object.entries(obj(t.unicos)).map(([k, v]) => [k, obj(v)] as const).filter(([, v]) => positivo(v.ex));
  return {
    versao: 1, liga: t.liga, quando: t.quando, exPorDivine: t.exPorDivine,
    moedas: Object.fromEntries(moedas.map(([k, v]) => [k, { ex: v.ex as number, volume: contagem(v.volume), codigo: v.codigo as string }])),
    unicos: Object.fromEntries(unicos.map(([k, v]) => [k, { ex: v.ex as number, anuncios: contagem(v.anuncios) }])),
  };
}

export function interpretarLigas(json: unknown): string[] {
  const ligas = lista(json).map(l => l.id).filter(texto);
  if (!ligas.length) throw new Error("poe.ninja não devolveu nenhuma liga");
  return ligas;
}

/** buscar: devolve o JSON ou lança erro. Um pedido por vez, com 1,2 s entre eles. */
export async function coletar(liga: string, buscar: (url: string) => Promise<unknown>, esperar: (ms: number) => Promise<unknown>, agora: () => Date = () => new Date()): Promise<Tabela> {
  const cambio: unknown[] = [], unicos: unknown[] = [];
  let falhas = 0;
  for (const [caminho, tipos, destino] of [["exchange/current", CAMBIO, cambio], ["stash/current/item", UNICOS, unicos]] as const) {
    for (const tipo of tipos) {
      await esperar(1200);
      try { destino.push(await buscar(url(caminho, liga, tipo))); } catch { falhas++; }
    }
  }
  if (falhas * 2 >= CAMBIO.length + UNICOS.length) throw new Error(`poe.ninja falhou em ${falhas} pedidos`);
  const t = montarTabela(liga, agora().toISOString(), cambio, unicos);
  if (!t.moedas["Divine Orb"]) throw new Error("poe.ninja não mandou o câmbio das moedas"); // sem ele, anúncio em divine some da conta
  return t;
}

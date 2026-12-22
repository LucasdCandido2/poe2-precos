// Roda no passo "publicar" do workflow, de dentro de out/: repõe do ramo baixado os mercado-*.json que esta rodada não gravou,
// só os de liga que o poe.ninja ainda lista ou com dado novo nos últimos 14 dias (manterPublicado). Uso: node ../repor.ts <anterior>
// Falhou: o passo falha e nada é publicado, e o que está no ar continua.
import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lerAnterior, manterPublicado } from "./cambio.ts";
import type { Indice } from "./ninja.ts";

const anterior = process.argv[2] ?? "../anterior";
const { ligas } = JSON.parse(readFileSync("indice.json", "utf8")) as Indice;
for (const f of readdirSync(anterior)) {
  if (!/^mercado-.+\.json$/.test(f) || existsSync(f)) continue;
  if (manterPublicado(lerAnterior(join(anterior, f)), ligas, Date.now())) copyFileSync(join(anterior, f), f);
  else console.log(f, "sai do ramo: liga fora do poe.ninja e sem dado novo há 14 dias, ou ilegível");
}

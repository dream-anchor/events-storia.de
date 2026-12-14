// Schreibt bestand.json. Aufruf und Bedingung: siehe ../bestand.ts.
import { ABLAEUFE, spiele } from "../bestand.ts";

if (!Deno.env.get("DURCHLAUF_WURZEL")) throw new Error("DURCHLAUF_WURZEL fehlt: die Referenz kommt immer vom alten Stand");
const { log } = console;
console.log = console.warn = console.error = () => {};
const alle = Object.fromEntries(await (async () => {
  const paare: [string, unknown][] = [];
  for (const name of Object.keys(ABLAEUFE)) paare.push([name, await spiele(name)]);
  return paare;
})());
Deno.writeTextFileSync(new URL("./bestand.json", import.meta.url), JSON.stringify(alle, null, 1) + "\n");
log(`${Object.keys(alle).length} Abläufe aufgenommen`);
Deno.exit(0);

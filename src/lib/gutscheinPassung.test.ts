// Stufenleiter der automatischen Verkleinerung (wie der PDF-Renderer). Ausführen: npx tsx --test src/lib/gutscheinPassung.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BETRAG_DECKEL_U,
  einpassen,
  GRUNDMASS,
  LOGO_FAKTOREN,
  MIN_ANLASS,
  MIN_NAME_AB_STUFE_1,
  MIN_NAME_STUFE_0,
  passeAn,
  SCHRITT,
  verkleinert,
  WIDMUNG_FAKTOREN,
  ZUSATZ_STUFEN,
  type Passung,
  type ZeilenElement,
} from "./gutscheinPassung";

const nah = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} sollte ${b} sein`);

test("Stufen wie im PDF: Widmung 2,4 / 2,2 / 2,0 / 1,8 / 1,6 u, Logo 11 / 9 / 7,5 u", () => {
  assert.deepEqual(WIDMUNG_FAKTOREN.map((f) => Math.round(f * 2.4 * 100) / 100), [2.4, 2.2, 2, 1.8, 1.6]);
  assert.deepEqual(LOGO_FAKTOREN.map((f) => Math.round(f * 11 * 100) / 100), [11, 9, 7.5]);
  nah(SCHRITT, 0.92);
});

test("einpassen: passt es schon bei Wunschgröße, bleibt alles 1", () => {
  assert.equal(einpassen(0.5, 2, () => 1), 1);
  assert.equal(einpassen(0.5, 2, () => 2), 1);
});

test("einpassen: verkleinert in Schritten von 0,92, bis die Zeilenzahl stimmt", () => {
  const zeilenBei = (f: number) => (f > 0.7 ? 3 : 2);
  // 0,92^4 = 0,716 (noch 3 Zeilen), 0,92^5 = 0,659 (2 Zeilen)
  nah(einpassen(0.5, 2, zeilenBei), Math.pow(SCHRITT, 5));
});

test("einpassen: passt es auch ganz klein nicht, gilt genau die Untergrenze (Text umbricht weiter)", () => {
  assert.equal(einpassen(0.5, 1, () => 4), 0.5);
  assert.equal(einpassen(0.4839, 1, () => 2), 0.4839);
});

/** Ein Gutschein, dessen Texte bei Faktor 1 so viele Zeilen brauchen: Zeilenzahl = aufgerundet (Länge-Verhältnis * Faktor). */
function aufgabe(opt: { name?: number; anlass?: number; von?: number; hatWidmung?: boolean; betragWunschU?: number; passtAb?: (p: Passung) => boolean }) {
  const aufrufe: Passung[] = [];
  const breite: Record<ZeilenElement, number> = { name: opt.name ?? 0.5, anlass: opt.anlass ?? 0.5, von: opt.von ?? 0.5 };
  return {
    aufrufe,
    a: {
      hatWidmung: opt.hatWidmung ?? false,
      betragWunschU: opt.betragWunschU ?? 14,
      // Text braucht (Breitenverhältnis bei Faktor 1) * Faktor an Zeilenbreiten
      zeilen: (e: ZeilenElement, f: number) => Math.max(1, Math.ceil(breite[e] * f - 1e-9)),
      passt: (p: Passung) => {
        aufrufe.push(p);
        return opt.passtAb ? opt.passtAb(p) : true;
      },
    },
  };
}

/** Das PDF verkleinert Schritt für Schritt: die Referenz, gegen die die Halbierung geprüft wird. */
function schrittweise(minFaktor: number, maxZeilen: number, zeilenBei: (f: number) => number): number {
  let f = 1;
  for (;;) {
    if (zeilenBei(f) <= maxZeilen || f <= minFaktor + 1e-9) return f;
    f = Math.max(minFaktor, f * SCHRITT);
  }
}

test("einpassen: gleiches Ergebnis wie schrittweises Verkleinern, mit weniger Messungen", () => {
  let gemessenHalbiert = 0;
  let gemessenSchritte = 0;
  for (const min of [0.5, MIN_NAME_STUFE_0, MIN_NAME_AB_STUFE_1]) {
    for (const maxZeilen of [1, 2]) {
      // Text mit Breitenverhältnis b (Zeilen = aufgerundet b * Faktor), b von 0,3 bis 12
      for (let b = 0.3; b <= 12; b += 0.07) {
        const zeilen = (f: number) => Math.max(1, Math.ceil(b * f - 1e-9));
        const zaehle = (zaehler: { n: number }) => (f: number) => {
          zaehler.n += 1;
          return zeilen(f);
        };
        const a = { n: 0 };
        const c = { n: 0 };
        const x = einpassen(min, maxZeilen, zaehle(a));
        const y = schrittweise(min, maxZeilen, zaehle(c));
        nah(x, y);
        gemessenHalbiert += a.n;
        gemessenSchritte += c.n;
      }
    }
  }
  assert.ok(gemessenHalbiert < gemessenSchritte, `${gemessenHalbiert} Messungen statt ${gemessenSchritte}`);
});

test("kurze Texte: Mockup-Maße, nur ein Versuch", () => {
  const { a, aufrufe } = aufgabe({});
  assert.deepEqual(passeAn(a), GRUNDMASS);
  assert.equal(aufrufe.length, 1);
});

test("Stufe 0: Name darf zwei Zeilen haben und bleibt dann groß; Stufe 1 zwingt ihn auf eine Zeile", () => {
  // Name braucht bei Faktor 1 zwei Zeilen Breite
  const stufe0 = aufgabe({ name: 2 });
  const p0 = passeAn(stufe0.a);
  assert.equal(p0.name, 1);
  assert.equal(p0.logo, LOGO_FAKTOREN[0]);

  // passt erst ab Stufe 1 (kleineres Logo)
  const stufe1 = aufgabe({ name: 2, passtAb: (p) => p.logo < 1 });
  const p1 = passeAn(stufe1.a);
  assert.equal(p1.logo, LOGO_FAKTOREN[1]);
  assert.ok(p1.name <= 0.5 + 1e-9, "einzeilig: Name höchstens halb so groß, wenn er zwei Zeilen breit ist");
  assert.ok(p1.name >= MIN_NAME_AB_STUFE_1 - 1e-9);
  assert.equal(p1.betrag, 1);
});

test("Reihenfolge: in jeder Verdichtungsstufe erst alle Widmungsgrößen, dann die nächste Stufe", () => {
  const { a, aufrufe } = aufgabe({ hatWidmung: true, passtAb: (p) => p.logo < 1 });
  passeAn(a);
  // Stufe 0: fünf Widmungsgrößen, alle erfolglos; Stufe 1 trifft gleich mit der größten Widmung
  assert.deepEqual(aufrufe.slice(0, 5).map((p) => p.widmung), [...WIDMUNG_FAKTOREN]);
  assert.ok(aufrufe.slice(0, 5).every((p) => p.logo === 1));
  assert.equal(aufrufe[5].logo, LOGO_FAKTOREN[1]);
  assert.equal(aufrufe[5].widmung, 1);
  assert.equal(aufrufe.length, 6);
});

test("ohne Widmung: je Verdichtungsstufe genau ein Versuch, bevor die Zusatzstufen beginnen", () => {
  // passt erst, wenn alles kleiner ist als in der letzten PDF-Stufe
  const { a, aufrufe } = aufgabe({ hatWidmung: false, passtAb: (p) => p.logo < LOGO_FAKTOREN[2] - 1e-9 });
  passeAn(a);
  assert.deepEqual(aufrufe.slice(0, 3).map((p) => p.logo), [...LOGO_FAKTOREN]);
  // danach die kleinste Zusatzstufe und die Halbierung dazwischen
  assert.ok(aufrufe.length <= 3 + 1 + Math.ceil(Math.log2(ZUSATZ_STUFEN)), `${aufrufe.length} Messungen`);
  assert.ok(aufrufe.length > 3);
});

/** Die letzte (kleinste) PDF-Stufe, wenn nichts passt: Betrag auf 10 u gedeckelt, Widmung 1,6 u, Logo 7,5 u, Name und Anlass an der Untergrenze. */
function letztePdfStufe(): Passung {
  const { a } = aufgabe({ hatWidmung: true, name: 9, anlass: 9, von: 9, passtAb: () => false });
  return verkleinert(passeAn(a), 1 / Math.pow(SCHRITT, ZUSATZ_STUFEN));
}

test("letzte PDF-Stufe: Betrag auf 10 u gedeckelt, Widmung 1,6 u, Logo 7,5 u, Name und Anlass an der Untergrenze", () => {
  const p = letztePdfStufe();
  nah(p.widmung, 1.6 / 2.4);
  nah(p.logo, 7.5 / 11);
  nah(p.betrag, BETRAG_DECKEL_U / 14);
  nah(p.name, MIN_NAME_AB_STUFE_1);
  nah(p.anlass, MIN_ANLASS);
});

test("Zusatzstufen: erst nach allen PDF-Stufen, alle Größen gleichmäßig mal 0,92^n, erster passender Schritt", () => {
  const ausgang = letztePdfStufe();
  const grenze = ausgang.betrag * Math.pow(SCHRITT, 5);
  const { a, aufrufe } = aufgabe({ hatWidmung: true, name: 9, anlass: 9, von: 9, passtAb: (p) => p.betrag <= grenze + 1e-9 });
  const p = passeAn(a);
  const z = Math.pow(SCHRITT, 5);
  nah(p.betrag, ausgang.betrag * z);
  nah(p.name, ausgang.name * z);
  nah(p.anlass, ausgang.anlass * z);
  nah(p.von, ausgang.von * z);
  nah(p.logo, ausgang.logo * z);
  nah(p.widmung, ausgang.widmung * z);
  // 3 PDF-Stufen mal 5 Widmungsgrößen ohne Erfolg, erst danach wird gleichmäßig verkleinert
  assert.ok(aufrufe.slice(0, 15).every((q) => q.betrag >= ausgang.betrag - 1e-9));
  assert.ok(aufrufe.slice(15).every((q) => q.betrag <= ausgang.betrag + 1e-9));
});

test("Zusatzstufen: passt nichts, bleibt die kleinste Zusatzstufe (0,92^24 der letzten PDF-Stufe)", () => {
  const ausgang = letztePdfStufe();
  const { a } = aufgabe({ hatWidmung: true, name: 9, anlass: 9, von: 9, passtAb: () => false });
  const p = passeAn(a);
  const z = Math.pow(SCHRITT, ZUSATZ_STUFEN);
  nah(p.widmung, ausgang.widmung * z);
  nah(p.logo, ausgang.logo * z);
  nah(p.betrag, ausgang.betrag * z);
  nah(p.name, ausgang.name * z);
  nah(p.anlass, ausgang.anlass * z);
});

test("Zusatzstufen: Halbierung findet denselben Schritt wie schrittweises Probieren", () => {
  for (let ziel = 1; ziel <= ZUSATZ_STUFEN; ziel += 1) {
    const grenze = (7.5 / 11) * Math.pow(SCHRITT, ziel) + 1e-9;
    const { a } = aufgabe({ hatWidmung: false, passtAb: (p) => p.logo <= grenze });
    nah(passeAn(a).logo, (7.5 / 11) * Math.pow(SCHRITT, ziel));
  }
});

test("Betragdeckel richtet sich nach der Wunschgröße: ohne Name und Widmung 17 u", () => {
  const { a } = aufgabe({ betragWunschU: 17, passtAb: (p) => p.betrag < 1 });
  nah(passeAn(a).betrag, 10 / 17);
});

test("Untergrenze des Namens: 3,0 u bei Wunsch 6,2 u auf Stufe 0, 2,2 u ab Stufe 1", () => {
  nah(MIN_NAME_STUFE_0, 3.0 / 6.2);
  nah(MIN_NAME_AB_STUFE_1, 2.2 / 6.2);
  // Name so lang, dass er nie in zwei Zeilen passt: Stufe 0 endet bei 3,0 u
  const { a, aufrufe } = aufgabe({ name: 40, passtAb: (p) => p.logo < 1 });
  passeAn(a);
  nah(aufrufe[0].name, MIN_NAME_STUFE_0);
  nah(aufrufe[1].name, MIN_NAME_AB_STUFE_1);
});

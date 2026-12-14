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
  WIDMUNG_FAKTOREN,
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

test("ohne Widmung: je Verdichtungsstufe genau ein Versuch", () => {
  const { a, aufrufe } = aufgabe({ hatWidmung: false, passtAb: () => false });
  passeAn(a);
  assert.equal(aufrufe.length, 3);
});

test("passt nichts: die kleinste Stufe bleibt (Betrag auf 10 u gedeckelt, Widmung 1,6 u, Logo 7,5 u)", () => {
  const { a } = aufgabe({ hatWidmung: true, name: 9, anlass: 9, von: 9, passtAb: () => false });
  const p = passeAn(a);
  nah(p.widmung, 1.6 / 2.4);
  nah(p.logo, 7.5 / 11);
  nah(p.betrag, BETRAG_DECKEL_U / 14);
  assert.equal(p.name, MIN_NAME_AB_STUFE_1);
  assert.equal(p.anlass, MIN_ANLASS);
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

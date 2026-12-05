// Termin-Regeln des Catering-Checkouts serverseitig (bisher nur als Hinweis im Browser, jetzt auch am Server erzwungen):
//  * Catering: mindestens 24 Stunden Vorlauf; Pizza-only: mindestens 1 Stunde und nur 12:00-14:30 / 18:00-22:30
//  * Lieferung für Samstag/Sonntag: bis Donnerstag 23:59 (Samstag: 2 Tage vorher, Sonntag: 3 Tage vorher)
//  * Täglich (auch Sonntag): Lieferung UND Abholung frühestens 11:00, für alle Bestellarten inkl. Events (Inhaber-Entscheidung 04.12.2026,
//    vorher: Sa/So 12:00). Pizza behält ihre eigenen Zeitfenster (12:00-14:30 / 18:00-22:30), die ohnehin ab 12:00 liegen.
//  * Kein Enddatum: Bestellungen sind beliebig weit im Voraus möglich. Einziges Limit ist ein technisches Sicherheitslimit gegen
//    Tippfehler/Unsinn (MAX_ADVANCE_DAYS = 730 Tage ab heute, Berliner Datum); es ist keine fachliche Grenze.
//  * Event-Buchungen: nur die 11:00-Untergrenze, sonst keine dieser Regeln (wie im Checkout)
// Zeiten sind Berlin-Ortszeit. Reine Funktion.
import { berlinParts, berlinToUtc } from "./giftPricing.ts";

export type ScheduleReject = "schedule_lead_time" | "schedule_pizza_window" | "schedule_pizza_lead_time" | "schedule_weekend_cutoff" | "schedule_too_early" | "schedule_too_far";

/** Technisches Sicherheitslimit (kein Geschäftsregel-Ende): 2 Jahre im Voraus. */
export const MAX_ADVANCE_DAYS = 730;
/** Früheste Uhrzeit für Lieferung UND Abholung, täglich (auch Sonntag), für alle Bestellarten (Inhaber-Entscheidung 04.12.2026). */
export const EARLIEST_ORDER_TIME = "11:00";
const EARLIEST_ORDER_MINUTES = 11 * 60;

const pad = (n: number) => String(n).padStart(2, "0");

function minusDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function checkOrderSchedule(p: { kind: "catering" | "event"; isPickup: boolean; isPizzaOnly: boolean; date: string; time: string }, now: Date): ScheduleReject | null {
  // Kein Slot vor 11:00, an keinem Tag und für keine Bestellart (auch Events); ungültige Uhrzeiten zählen als zu früh.
  const [eh, em] = p.time.split(":").map(Number);
  if (!(eh * 60 + em >= EARLIEST_ORDER_MINUTES)) return "schedule_too_early";
  if (p.kind === "event") return null;
  if (p.date > minusDays(berlinParts(now).date, -MAX_ADVANCE_DAYS)) return "schedule_too_far";
  const dow = new Date(`${p.date}T12:00:00Z`).getUTCDay(); // 0 So, 6 Sa
  if (!p.isPickup && (dow === 0 || dow === 6)) {
    const deadline = berlinToUtc(minusDays(p.date, dow === 6 ? 2 : 3), "23:59");
    if (now.getTime() > deadline.getTime() + 59_000) return "schedule_weekend_cutoff";
  }
  const at = berlinToUtc(p.date, p.time).getTime();
  if (p.isPizzaOnly) {
    const [h, m] = p.time.split(":").map(Number);
    const t = h * 60 + m;
    // Abholung: täglich 11:00-22:00 durchgehend, keine Mittagspause (Inhaber 05.12.2026); Lieferung behält die Pizza-Fenster.
    const ok = p.isPickup ? t >= 11 * 60 && t <= 22 * 60 : (t >= 12 * 60 && t <= 14 * 60 + 30) || (t >= 18 * 60 && t <= 22 * 60 + 30);
    if (!ok) return "schedule_pizza_window";
    if (at < now.getTime() + 3600_000) return "schedule_pizza_lead_time";
    return null;
  }
  if (at < now.getTime() + 24 * 3600_000) return "schedule_lead_time";
  return null;
}

/**
 * Elektronische Widerrufsfunktion nach § 356a BGB (seit 19.06.2026; Umsetzung von Art. 11a RL 2011/83/EU
 * i. d. F. der RL (EU) 2023/2673). Reine Logik ohne Netz/DB: Eingabeprüfung, Wortlaut der Widerrufserklärung,
 * Eingangsbestätigung (Kunde) und Benachrichtigung (Betrieb). Genutzt von submit-contract-withdrawal.
 *
 * Gesetzliche Eckpunkte (Quelle: https://www.gesetze-im-internet.de/bgb/__356a.html):
 *  - Abs. 2: erfasst werden NUR Name, Identifizierung des Vertrags (bzw. des widerrufenen Teils) und das elektronische
 *    Kommunikationsmittel für die Eingangsbestätigung. Weitere Angaben (Bestelldatum, Grund) sind höchstens freiwillig.
 *  - Abs. 3: Bestätigungsfunktion „Widerruf bestätigen“ (zweiter Schritt im Frontend; Server verlangt confirmed=true).
 *  - Abs. 4: unverzüglich Eingangsbestätigung auf dauerhaftem Datenträger (E-Mail) mit Inhalt der Erklärung sowie
 *    Datum und Uhrzeit des Eingangs. Die Bestätigung belegt nur den Eingang, nicht die Wirksamkeit des Widerrufs.
 */

export type WithdrawalLang = "de" | "en";
export type ContractType = "voucher" | "gift_basket" | "other";

export interface WithdrawalInput {
  contract_type: ContractType;
  customer_name: string;
  contract_reference: string;
  partial_scope: string | null;
  confirmation_email: string;
  order_date: string | null;
  language: WithdrawalLang;
}

export class WithdrawalValidationError extends Error {
  constructor(public field: string) {
    super(`invalid_${field}`);
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONTRACT_TYPES: ContractType[] = ["voucher", "gift_basket", "other"];

/** Entfernt Steuerzeichen (außer Tab/Zeilenumbruch); ohne Regex, damit eslint und deno lint gleichermaßen zufrieden sind. */
function stripControl(v: string): string {
  let out = "";
  for (const ch of v) {
    const c = ch.charCodeAt(0);
    if ((c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 127) continue;
    out += ch;
  }
  return out;
}

/** Steuerzeichen raus, Leerraum normalisieren, kürzen. */
function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return stripControl(v).replace(/[\r\n]+/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);
}

/**
 * Prüft den Request-Body. Pflicht nach § 356a Abs. 2 BGB: Name, Vertragsidentifikation, E-Mail.
 * Der Bestätigungsschritt (§ 356a Abs. 3 BGB) muss mit confirmed === true belegt sein.
 */
export function parseWithdrawalInput(b: Record<string, unknown>): WithdrawalInput {
  if (b.confirmed !== true) throw new WithdrawalValidationError("confirmed");
  const contract_type = CONTRACT_TYPES.includes(b.contract_type as ContractType) ? (b.contract_type as ContractType) : null;
  if (!contract_type) throw new WithdrawalValidationError("contract_type");
  const customer_name = cleanText(b.customer_name, 200);
  if (customer_name.length < 2) throw new WithdrawalValidationError("customer_name");
  const contract_reference = cleanText(b.contract_reference, 200);
  if (contract_reference.length < 2) throw new WithdrawalValidationError("contract_reference");
  const confirmation_email = cleanText(b.confirmation_email, 254).toLowerCase();
  if (!EMAIL_RE.test(confirmation_email)) throw new WithdrawalValidationError("confirmation_email");
  const partialRaw = typeof b.partial_scope === "string" ? b.partial_scope.replace(/\r\n/g, "\n").slice(0, 1000).trim() : "";
  const partial_scope = stripControl(partialRaw) || null;
  let order_date: string | null = null;
  if (typeof b.order_date === "string" && b.order_date.trim()) {
    const d = b.order_date.trim();
    if (!DATE_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) throw new WithdrawalValidationError("order_date");
    order_date = d;
  }
  const language: WithdrawalLang = b.language === "en" ? "en" : "de";
  return { contract_type, customer_name, contract_reference, partial_scope, confirmation_email, order_date, language };
}

/** Normalisierte Vertragsnummer für die interne Zuordnung (GK-26-00012, Gutscheincode). */
export function normalizeReference(ref: string): string {
  return ref.trim().toUpperCase().replace(/\s+/g, "");
}

const TYPE_LABEL: Record<ContractType, Record<WithdrawalLang, string>> = {
  voucher: { de: "Kauf eines Gutscheins", en: "purchase of a voucher" },
  gift_basket: { de: "Kauf eines Geschenkkorbs", en: "purchase of a gift basket" },
  other: { de: "sonstiger Vertrag", en: "other contract" },
};

/** Datum und Uhrzeit in deutscher Zeit (Europe/Berlin), z. B. "14.12.2026, 15:04:09 Uhr (MEZ)". */
export function formatReceivedAt(iso: string, lang: WithdrawalLang): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZoneName: "short",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const date = `${get("day")}.${get("month")}.${get("year")}`;
  const time = `${get("hour")}:${get("minute")}:${get("second")}`;
  const tz = get("timeZoneName");
  return lang === "de" ? `${date}, ${time} Uhr (${tz})` : `${get("day")}/${get("month")}/${get("year")}, ${time} (${tz}, Munich time)`;
}

function fmtOrderDate(d: string, lang: WithdrawalLang): string {
  const [y, m, day] = d.split("-");
  return lang === "de" ? `${day}.${m}.${y}` : `${day}/${m}/${y}`;
}

/**
 * Inhalt der Widerrufserklärung im Wortlaut (wird gespeichert und in der Eingangsbestätigung wiedergegeben).
 * Sprache: die vom Verbraucher gewählte Oberflächensprache.
 */
export function buildStatementText(i: WithdrawalInput): string {
  const de = i.language === "de";
  const lines: string[] = [];
  if (de) {
    lines.push(
      i.partial_scope
        ? "Hiermit widerrufe ich den folgenden Teil des von mir abgeschlossenen Vertrags:"
        : "Hiermit widerrufe ich den von mir abgeschlossenen Vertrag.",
    );
    if (i.partial_scope) lines.push(`Widerrufener Teil: ${i.partial_scope}`);
    lines.push(`Vertrag: ${TYPE_LABEL[i.contract_type].de}`);
    lines.push(`Bestellnummer / Gutscheincode / Vertragsangabe: ${i.contract_reference}`);
    if (i.order_date) lines.push(`Bestellt am: ${fmtOrderDate(i.order_date, "de")}`);
    lines.push(`Name: ${i.customer_name}`);
    lines.push(`E-Mail für die Eingangsbestätigung: ${i.confirmation_email}`);
  } else {
    lines.push(
      i.partial_scope
        ? "I hereby withdraw from the following part of the contract concluded by me:"
        : "I hereby withdraw from the contract concluded by me.",
    );
    if (i.partial_scope) lines.push(`Part withdrawn: ${i.partial_scope}`);
    lines.push(`Contract: ${TYPE_LABEL[i.contract_type].en}`);
    lines.push(`Order number / voucher code / contract details: ${i.contract_reference}`);
    if (i.order_date) lines.push(`Ordered on: ${fmtOrderDate(i.order_date, "en")}`);
    lines.push(`Name: ${i.customer_name}`);
    lines.push(`Email for the acknowledgement of receipt: ${i.confirmation_email}`);
  }
  return lines.join("\n");
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const nl2br = (s: string) => esc(s).replace(/\n/g, "<br>");

function wrap(body: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:600px">${body}
  <p style="font-size:12px;color:#666;margin-top:24px">Speranza GmbH · STORIA · Karlstraße 47a · 80333 München · Telefon +49 89 51519696 · info@events-storia.de</p></div>`;
}

export interface StoredWithdrawal {
  reference_number: string;
  received_at: string;
  statement_text: string;
}

/**
 * Eingangsbestätigung an den Verbraucher (§ 356a Abs. 4 BGB): Inhalt der Erklärung + Datum/Uhrzeit des Eingangs.
 * Bewusst KEINE Aussage, der Widerruf sei wirksam (die Bestätigung belegt nur den Eingang).
 */
export function customerConfirmationMail(i: WithdrawalInput, w: StoredWithdrawal): { subject: string; html: string } {
  const de = i.language === "de";
  const when = formatReceivedAt(w.received_at, i.language);
  if (de) {
    return {
      subject: `Eingangsbestätigung Ihres Widerrufs (${w.reference_number})`,
      html: wrap(`<p>Guten Tag ${esc(i.customer_name)},</p>
        <p>wir bestätigen den Eingang Ihrer Widerrufserklärung, die Sie über die Widerrufsfunktion auf www.events-storia.de abgegeben haben.</p>
        <p><b>Eingegangen am:</b> ${esc(when)}<br><b>Eingangsnummer:</b> ${esc(w.reference_number)}</p>
        <p><b>Inhalt Ihrer Widerrufserklärung:</b></p>
        <div style="background:#f6f6f6;border-left:3px solid #9a1b1f;padding:10px 14px;margin:8px 0 16px">${nl2br(w.statement_text)}</div>
        <p>Diese E-Mail bestätigt den Eingang Ihrer Erklärung. Wir prüfen Ihren Widerruf und melden uns bei Ihnen zur weiteren Abwicklung.</p>
        <p>Bei Fragen antworten Sie einfach auf diese E-Mail.</p>
        <p>Ihr STORIA-Team</p>`),
    };
  }
  return {
    subject: `Acknowledgement of receipt of your withdrawal (${w.reference_number})`,
    html: wrap(`<p>Hello ${esc(i.customer_name)},</p>
      <p>we confirm receipt of the notice of withdrawal you submitted via the withdrawal function on www.events-storia.de.</p>
      <p><b>Received on:</b> ${esc(when)}<br><b>Reference number:</b> ${esc(w.reference_number)}</p>
      <p><b>Content of your notice of withdrawal:</b></p>
      <div style="background:#f6f6f6;border-left:3px solid #9a1b1f;padding:10px 14px;margin:8px 0 16px">${nl2br(w.statement_text)}</div>
      <p>This email confirms receipt of your notice. We will review your withdrawal and get back to you regarding the next steps.</p>
      <p>If you have any questions, simply reply to this email.</p>
      <p>Your STORIA team</p>`),
  };
}

export interface MatchInfo {
  voucher?: { code: string; status: string; purchaser_email: string; paid_at: string | null } | null;
  giftOrder?: { order_number: string; status: string; customer_email: string; created_at: string } | null;
}

/** Benachrichtigung an den Betrieb (deutsch). */
export function operatorNotificationMail(
  i: WithdrawalInput,
  w: StoredWithdrawal,
  match: MatchInfo,
  confirmationSent: boolean,
): { subject: string; html: string } {
  const when = formatReceivedAt(w.received_at, "de");
  const subject = `WIDERRUF eingegangen: ${TYPE_LABEL[i.contract_type].de} – ${i.contract_reference} (${w.reference_number})`;
  const matchLines: string[] = [];
  if (match.giftOrder) {
    const g = match.giftOrder;
    const mailOk = g.customer_email.toLowerCase() === i.confirmation_email;
    matchLines.push(`Zugeordnet: Geschenkkorb-Bestellung ${esc(g.order_number)} (Status ${esc(g.status)}, bestellt ${esc(g.created_at.slice(0, 10))}), E-Mail ${mailOk ? "stimmt überein" : `weicht ab: ${esc(g.customer_email)}`}`);
  }
  if (match.voucher) {
    const v = match.voucher;
    const mailOk = v.purchaser_email.toLowerCase() === i.confirmation_email;
    matchLines.push(`Zugeordnet: Gutschein ${esc(v.code)} (Status ${esc(v.status)}${v.paid_at ? `, bezahlt ${esc(v.paid_at.slice(0, 10))}` : ""}), E-Mail ${mailOk ? "stimmt überein" : `weicht ab: ${esc(v.purchaser_email)}`}`);
  }
  if (matchLines.length === 0) matchLines.push("Keine automatische Zuordnung zu einer Bestellung möglich – bitte manuell prüfen.");
  return {
    subject,
    html: wrap(`<p><b>${esc(subject)}</b></p>
      <p><b>Eingegangen am:</b> ${esc(when)}<br><b>Eingangsnummer:</b> ${esc(w.reference_number)}</p>
      <div style="background:#f6f6f6;border-left:3px solid #9a1b1f;padding:10px 14px;margin:8px 0 16px">${nl2br(w.statement_text)}</div>
      <p>${matchLines.join("<br>")}</p>
      <p><b>Eingangsbestätigung an den Kunden:</b> ${confirmationSent ? "versendet" : "<span style=\"color:#b00\">FEHLGESCHLAGEN – bitte manuell bestätigen</span>"}</p>
      <p style="font-size:13px">Nächste Schritte: Widerrufsfrist und Ausschlussgründe prüfen, Erstattung binnen 14 Tagen ab Eingang veranlassen (bei Geschenkkörben ggf. nach Rückerhalt der Ware), Kunden informieren. Bei Gutscheinen den Code sperren.</p>`),
  };
}

// Shared bilingual content for outbound customer emails.
// Used by send-payment-email, send-payment-confirmation-v2,
// send-menu-confirmation, send-customer-response-copy and
// send-cancellation-notification.

import type { CustomerLang } from './customer-language.ts';

type Dict = Record<CustomerLang, string>;

export const LOCALE_MAP: Record<CustomerLang, string> = {
  de: 'de-DE',
  en: 'en-GB',
  it: 'it-IT',
  fr: 'fr-FR',
};

export function formatCurrency(lang: CustomerLang, cents: number): string {
  return new Intl.NumberFormat(LOCALE_MAP[lang], { style: 'currency', currency: 'EUR' })
    .format(cents / 100);
}

export function formatCurrencyEuro(lang: CustomerLang, euros: number): string {
  return new Intl.NumberFormat(LOCALE_MAP[lang], { style: 'currency', currency: 'EUR' })
    .format(euros);
}

export function formatDate(lang: CustomerLang, iso: string): string {
  return new Date(iso).toLocaleDateString(LOCALE_MAP[lang]);
}

export function formatDateLong(lang: CustomerLang, iso: string): string {
  return new Date(iso).toLocaleDateString(LOCALE_MAP[lang], {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
  });
}

export function formatDateTime(lang: CustomerLang, iso: string): string {
  return new Date(iso).toLocaleString(LOCALE_MAP[lang], {
    dateStyle: 'long', timeStyle: 'short',
  });
}

export const STRINGS: Record<string, Dict> = {
  greeting: { de: 'Guten Tag', en: 'Hello', it: 'Buongiorno', fr: 'Bonjour' },
  signOff: { de: 'Herzliche Grüße,', en: 'Best regards,', it: 'Cordiali saluti,', fr: 'Cordialement,' },
  teamSignature: {
    de: 'Ihr STORIA Events Team',
    en: 'Your STORIA Events Team',
    it: 'Il vostro Team STORIA Events',
    fr: 'Votre équipe STORIA Events',
  },
  questionsLine: {
    de: 'Bei Fragen stehen wir Ihnen jederzeit gerne zur Verfügung:',
    en: 'If you have any questions, we are happy to help:',
    it: 'In caso di domande, siamo a Vostra disposizione:',
    fr: 'Pour toute question, nous sommes à votre disposition :',
  },
  cancellationTermsTitle: {
    de: 'Stornobedingungen:',
    en: 'Cancellation terms:',
    it: 'Condizioni di disdetta:',
    fr: "Conditions d'annulation :",
  },
  cancellationTermsBody: {
    de: 'Bis 30 Tage vor der Veranstaltung kostenfrei · 29 bis 15 Tage vorher 25\u00a0% · 14 bis 8 Tage vorher 50\u00a0% · 7 Tage bis mehr als 48 Stunden vorher 80\u00a0% · 48 Stunden vorher oder weniger sowie bei Nichterscheinen 90\u00a0% des vereinbarten Auftragswerts. Die Staffel gilt nur für die Absage der ganzen Veranstaltung. Bei Dritten beauftragte Leistungen (Mietmobiliar, Technik, Personal), die nicht mehr kostenfrei stornierbar sind, werden zusätzlich berechnet. Gästezahl: bis 30 Tage vorher beliebig oft kostenfrei verringerbar, danach bis 48 Stunden vorher noch um bis zu 5\u00a0% (berechnet wird mindestens diese Zahl abzüglich 5\u00a0%, z. B. bei 100 Gästen mindestens 95 Personen). Anzahlungen verrechnen wir. Der Nachweis eines geringeren Schadens bleibt Ihnen unbenommen.',
    en: 'Free of charge up to 30 days before the event · 29 to 15 days before 25\u00a0% · 14 to 8 days before 50\u00a0% · 7 days to more than 48 hours before 80\u00a0% · 48 hours before or less, and for no-shows, 90\u00a0% of the agreed order value. The scale applies only to the cancellation of the entire event. Services commissioned from third parties (rented furniture, equipment, staff) that can no longer be cancelled free of charge are charged in addition. Guest numbers: can be reduced free of charge as often as you like up to 30 days before; after that, by up to 5\u00a0% until 48 hours before (we charge at least that number less 5\u00a0%, e.g. at least 95 people for 100 guests). Deposits are offset. You remain free to prove that the damage was lower.',
    it: "Gratuita fino a 30 giorni prima dell'evento · da 29 a 15 giorni prima 25\u00a0% · da 14 a 8 giorni prima 50\u00a0% · da 7 giorni a più di 48 ore prima 80\u00a0% · 48 ore prima o meno, e in caso di mancata presentazione, 90\u00a0% del valore concordato dell'incarico. La scala vale solo per l'annullamento dell'intero evento. I servizi commissionati a terzi (arredi a noleggio, tecnica, personale) che non possono più essere annullati gratuitamente vengono addebitati in aggiunta. Numero di ospiti: riducibile gratuitamente, quante volte si desidera, fino a 30 giorni prima; successivamente, fino a 48 ore prima, ancora fino al 5\u00a0% (si addebita almeno questo numero meno il 5\u00a0%, ad es. almeno 95 persone con 100 ospiti). Gli acconti vengono compensati. Resta salva la possibilità di dimostrare un danno minore.",
    fr: "Gratuit jusqu'à 30 jours avant l'événement · de 29 à 15 jours avant 25\u00a0% · de 14 à 8 jours avant 50\u00a0% · de 7 jours à plus de 48 heures avant 80\u00a0% · 48 heures avant ou moins, et en cas d'absence, 90\u00a0% de la valeur convenue de la commande. Le barème ne s'applique qu'à l'annulation de l'ensemble de l'événement. Les prestations commandées auprès de tiers (mobilier de location, technique, personnel) qui ne peuvent plus être annulées sans frais sont facturées en sus. Nombre de convives : réductible sans frais, aussi souvent que souhaité, jusqu'à 30 jours avant ; ensuite, jusqu'à 48 heures avant, encore de 5\u00a0% au maximum (au minimum ce nombre moins 5\u00a0% est facturé, p. ex. au moins 95 personnes pour 100 convives). Les acomptes sont imputés. Vous restez libre de prouver un préjudice moindre.",
  },
  cancellationTermsFootnote: {
    de: 'Vollständige Bedingungen: AGB § 12 und § 13 –',
    en: 'Full conditions: Terms and Conditions § 12 and § 13 (German only) –',
    it: 'Condizioni complete: AGB § 12 e § 13 (solo in tedesco) –',
    fr: 'Conditions complètes : CGV (AGB) § 12 et § 13 (en allemand uniquement) –',
  },
  payNowCta: { de: 'Jetzt bezahlen →', en: 'Pay now →', it: 'Paga ora →', fr: 'Payer maintenant →' },
  paymentLinkValidity: {
    de: 'Sie können per Kreditkarte, SEPA-Lastschrift oder – bei Firmenbuchungen – auf Rechnung über Billie bezahlen. Der Zahlungslink ist 72 Stunden gültig.',
    en: 'You can pay by credit card, SEPA direct debit or – for company bookings – by invoice via Billie. The payment link is valid for 72 hours.',
    it: 'Potete pagare con carta di credito, addebito SEPA o – per le aziende – tramite fattura con Billie. Il link è valido per 72 ore.',
    fr: "Paiement par carte bancaire, prélèvement SEPA ou – pour les entreprises – sur facture via Billie. Le lien est valable 72 heures.",
  },
  legalDisclaimer: {
    de: 'Mit der Zahlung bestätigen Sie die Buchung zu den vereinbarten Konditionen. Es gelten unsere AGB (www.events-storia.de/agb). Da es sich um eine Leistung zu einem bestimmten Termin handelt, besteht kein Widerrufsrecht (§ 312g Abs. 2 Nr. 9 BGB). Für Absagen gelten die Stornobedingungen gemäß AGB § 13.',
    en: 'By paying you confirm the booking under the agreed conditions. Our terms and conditions apply (www.events-storia.de/agb; only the German version is binding). As this is a service on a specific date, no right of withdrawal applies (§ 312g (2) no. 9 German Civil Code). Cancellations are governed by § 13 of our terms.',
    it: "Con il pagamento confermate la prenotazione alle condizioni concordate. Si applicano le nostre condizioni generali (www.events-storia.de/agb; fa fede solo la versione tedesca). Trattandosi di un servizio in una data specifica, non sussiste diritto di recesso (§ 312g comma 2 n. 9 BGB). Per le disdette vale il § 13 delle nostre condizioni generali.",
    fr: "Par votre paiement, vous confirmez la réservation aux conditions convenues. Nos CGV s'appliquent (www.events-storia.de/agb ; seule la version allemande fait foi). S'agissant d'une prestation à une date précise, aucun droit de rétractation ne s'applique (§ 312g al. 2 n° 9 BGB). Les annulations sont régies par le § 13 de nos CGV.",
  },
  privacyImprint: { de: 'Datenschutzerklärung', en: 'Privacy Policy', it: 'Informativa sulla privacy', fr: 'Politique de confidentialité' },
  imprint: { de: 'Impressum', en: 'Imprint', it: 'Note legali', fr: 'Mentions légales' },
  paymentTypeDeposit: { de: 'Anzahlung', en: 'Deposit', it: 'Acconto', fr: 'Acompte' },
  paymentTypePrepayment: { de: 'Vorauszahlung', en: 'Prepayment', it: 'Pagamento anticipato', fr: 'Paiement anticipé' },
  paymentTypeFinal: { de: 'Endabrechnung', en: 'Final payment', it: 'Saldo finale', fr: 'Solde final' },
  paymentTypeBalance: { de: 'Zahlung', en: 'Payment', it: 'Pagamento', fr: 'Paiement' },
};

export function t(lang: CustomerLang, key: keyof typeof STRINGS): string {
  return STRINGS[key]?.[lang] ?? STRINGS[key]?.de ?? String(key);
}

export function paymentTypeLabel(lang: CustomerLang, type: string): string {
  if (type === 'deposit') return t(lang, 'paymentTypeDeposit');
  if (type === 'prepayment') return t(lang, 'paymentTypePrepayment');
  if (type === 'final') return t(lang, 'paymentTypeFinal');
  return t(lang, 'paymentTypeBalance');
}

export const SEPARATOR_HTML = `<div style="border-top:1px dashed #d9d2c5;margin:32px 0;"></div>`;
export const SEPARATOR_TEXT = `\n\n— — — — — — — — — — — — — — — — — — — —\n\n`;

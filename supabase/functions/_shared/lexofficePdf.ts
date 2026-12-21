/**
 * LexOffice: Rechnungs-PDF abrufen (2 Schritte: /invoices/:id/document -> /files/:id) und Rechnungsnummer lesen.
 * Gemeinsam genutzt von send-invoice-email (Veranstaltungen) und der Geschenkkorb-Rechnungsmail.
 */
type Log = (step: string, details?: Record<string, unknown>) => void;

/** Fetch the invoice PDF from LexOffice (2-step: /invoices/:id/document → /files/:id). Standard: 5 Versuche mit wachsender Pause. */
export async function fetchInvoicePdf(
  invoiceId: string,
  apiKey: string,
  opts: { attempts?: number; log?: Log } = {},
): Promise<Uint8Array | null> {
  const attempts = opts.attempts ?? 5;
  const log: Log = opts.log ?? (() => {});
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, 1500 * i));
    try {
      const docRes = await fetch(`https://api.lexoffice.io/v1/invoices/${invoiceId}/document`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      });
      if (docRes.status === 406) { log('PDF not ready', { attempt: i + 1 }); continue; }
      if (!docRes.ok) { log('document endpoint failed', { status: docRes.status }); continue; }
      const docData = await docRes.json();
      const fileId = docData?.documentFileId;
      if (!fileId) continue;
      const fileRes = await fetch(`https://api.lexoffice.io/v1/files/${fileId}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/pdf' },
      });
      if (!fileRes.ok) { log('file endpoint failed', { status: fileRes.status }); continue; }
      const buf = await fileRes.arrayBuffer();
      return new Uint8Array(buf);
    } catch (e) {
      log('PDF fetch exception', { attempt: i + 1, err: String(e) });
    }
  }
  return null;
}

export function pdfToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Rechnungsnummer (voucherNumber) einer LexOffice-Rechnung; null, wenn nicht lesbar. */
export async function fetchInvoiceNumber(invoiceId: string, apiKey: string): Promise<string | null> {
  try {
    const res = await fetch(`https://api.lexoffice.io/v1/invoices/${invoiceId}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const inv = await res.json();
    const nr = typeof inv?.voucherNumber === 'string' ? inv.voucherNumber.trim() : '';
    return nr || null;
  } catch {
    return null;
  }
}

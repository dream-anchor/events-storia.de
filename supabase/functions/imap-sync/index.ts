// IMAP Sync für info@events-storia.de
// Phase A: Inkrementeller Pull aus INBOX
// Phase B: Reconciliation (alle 10 Minuten) — erkennt verschobene/gelöschte Mails

import { ImapFlow } from "npm:imapflow@1.0.164";
import { simpleParser } from "npm:mailparser@3.7.1";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const IMAP_HOST = Deno.env.get("IMAP_HOST")!;
const IMAP_PORT = parseInt(Deno.env.get("IMAP_PORT") ?? "993");
const IMAP_USER = Deno.env.get("IMAP_USER")!;
const IMAP_PASSWORD = Deno.env.get("IMAP_PASSWORD")!;

const MAX_PER_RUN = 5;
const RECONCILE_INTERVAL_MS = 10 * 60 * 1000;
const LARGE_MAIL_BYTES = 200 * 1024;
const BUCKET = "email-attachments";
const MAX_DRAFTS_PER_RUN = 30;

// Eigene Outbound-Adressen — Mails von diesen Absendern sind Kopien
// unserer eigenen Outbound-Mails und gehören nicht in den Posteingang.
const OWN_OUTBOUND_EMAILS = new Set<string>([
  "info@events-storia.de",
]);
const OWN_OUTBOUND_DOMAIN_SUFFIXES = [
  "@reply.events-storia.de",
];

function isOwnOutbound(fromEmail: string | null | undefined): boolean {
  if (!fromEmail) return false;
  const lower = fromEmail.toLowerCase();
  if (OWN_OUTBOUND_EMAILS.has(lower)) return true;
  return OWN_OUTBOUND_DOMAIN_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/**
 * Prüft, ob eine Message-ID bereits als Maestro-Outbound in v2_event_emails archiviert ist.
 * Wird genutzt, um Sent-Mails (Apple Mail) und INBOX-Kopien eigener Mails zu deduplizieren.
 */
async function existsInOutboundArchive(messageId: string | null | undefined): Promise<boolean> {
  if (!messageId) return false;
  const cleaned = messageId.replace(/^<|>$/g, "").trim();
  if (!cleaned) return false;
  // resend_message_id (Maestro hat via Resend gesendet)
  const { data: r1 } = await supabase
    .from("v2_event_emails")
    .select("id")
    .eq("resend_message_id", cleaned)
    .limit(1)
    .maybeSingle();
  if (r1) return true;
  // source_message_id (UUID-Form, falls so verlinkt)
  return false;
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { persistSession: false },
});

function sanitizeFilename(name: string): string {
  return (name || "attachment")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 120);
}

function stripBrackets(s: string | undefined | null): string | null {
  if (!s) return null;
  return s.replace(/^<|>$/g, "").trim() || null;
}

function addrList(arr: any): { name: string | null; email: string }[] {
  if (!arr) return [];
  const items = Array.isArray(arr) ? arr : arr.value ?? [];
  return items
    .map((a: any) => ({ name: a.name || null, email: (a.address || "").toLowerCase() }))
    .filter((a: any) => a.email);
}

async function getSyncState(folder: string) {
  const { data, error } = await supabase
    .from("imap_sync_state")
    .select("*")
    .eq("folder_name", folder)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const { data: inserted, error: insErr } = await supabase
      .from("imap_sync_state")
      .insert({ folder_name: folder, last_uid: 0 })
      .select()
      .single();
    if (insErr) throw insErr;
    return inserted;
  }
  return data;
}

async function setSyncError(folder: string, err: string) {
  await supabase
    .from("imap_sync_state")
    .update({ last_error: err.slice(0, 2000), last_error_at: new Date().toISOString() })
    .eq("folder_name", folder);
}

async function uploadAttachments(emailId: string, attachments: any[]) {
  for (const att of attachments) {
    try {
      const filename = sanitizeFilename(att.filename || "attachment.bin");
      const attId = crypto.randomUUID();
      const path = `emails/${emailId}/${attId}-${filename}`;
      const buf: Uint8Array =
        att.content instanceof Uint8Array
          ? att.content
          : new Uint8Array(att.content ?? []);
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, buf, {
          contentType: att.contentType || "application/octet-stream",
          upsert: false,
        });
      if (upErr) throw upErr;
      const { error: rowErr } = await supabase.from("email_attachments").insert({
        id: attId,
        email_id: emailId,
        filename: att.filename || "attachment.bin",
        mime_type: att.contentType || "application/octet-stream",
        size_bytes: att.size ?? buf.length,
        is_inline: !!att.related,
        content_id: stripBrackets(att.contentId),
        storage_path: path,
      });
      if (rowErr) throw rowErr;
    } catch (e) {
      console.error("Attachment failed:", e);
    }
  }
}

async function tryFolders(client: ImapFlow, candidates: string[]): Promise<string | null> {
  for (const f of candidates) {
    try {
      const lock = await client.getMailboxLock(f);
      lock.release();
      return f;
    } catch {
      // continue
    }
  }
  return null;
}

async function findByMessageId(
  client: ImapFlow,
  folder: string,
  messageId: string,
): Promise<boolean> {
  let lock;
  try {
    lock = await client.getMailboxLock(folder);
    const uids = await client.search({ header: { "message-id": messageId } }, { uid: true });
    return Array.isArray(uids) && uids.length > 0;
  } catch {
    return false;
  } finally {
    try { lock?.release(); } catch { /* ignore */ }
  }
}

/**
 * @param stateName  Kanonischer Name in imap_sync_state (z.B. 'INBOX' oder 'SENT')
 * @param folderPath Tatsächlicher IMAP-Pfad (z.B. 'INBOX', 'Sent', 'Gesendete Objekte', 'INBOX.Sent')
 * @param direction  'inbound' für INBOX-style, 'outbound_manual' für SENT
 */
async function phaseA(
  client: ImapFlow,
  stateName: string,
  folderPath: string,
  direction: "inbound" | "outbound_manual",
): Promise<{ folder: string; processed: number; skippedOwn: number; skippedDup: number; maxUid: number }> {
  const state = await getSyncState(stateName);
  const lastUid = Number(state.last_uid || 0);
  let processed = 0;
  let skippedOwn = 0;
  let skippedDup = 0;
  let maxUid = lastUid;

  const lock = await client.getMailboxLock(folderPath);
  try {
    const range = `${lastUid + 1}:*`;
    const uids: number[] = [];
    for await (const msg of client.fetch(range, { uid: true }, { uid: true })) {
      if (msg.uid && msg.uid > lastUid) uids.push(msg.uid);
    }
    uids.sort((a, b) => a - b);
    const slice = uids.slice(0, MAX_PER_RUN);

    for (const uid of slice) {
      try {
        // Erst envelope + size, um große Mails schlank zu speichern
        const meta = await client.fetchOne(
          String(uid),
          { uid: true, flags: true, internalDate: true, envelope: true, size: true },
          { uid: true },
        );
        if (!meta) { maxUid = Math.max(maxUid, uid); continue; }
        const rawSize = Number(meta.size ?? 0);
        const isLarge = rawSize > LARGE_MAIL_BYTES;

        let parsed: any = {};
        let sourceBuf: Uint8Array | null = null;
        if (!isLarge) {
          const full = await client.fetchOne(
            String(uid),
            { source: true },
            { uid: true },
          );
          sourceBuf = (full?.source as Uint8Array) ?? null;
          if (sourceBuf) {
            parsed = await simpleParser(sourceBuf, {
              skipImageLinks: true,
              skipHtmlToText: true,
              skipTextToHtml: true,
            });
          }
        }
        // Fallback: envelope-basierte Felder, falls kein Body geparsed wurde
        const env = meta.envelope ?? {};
        if (!parsed.from && env.from) parsed.from = env.from;
        if (!parsed.to && env.to) parsed.to = env.to;
        if (!parsed.cc && env.cc) parsed.cc = env.cc;
        if (!parsed.subject && env.subject) parsed.subject = env.subject;
        if (!parsed.messageId && env.messageId) parsed.messageId = env.messageId;
        if (!parsed.date && env.date) parsed.date = env.date;
        if (!parsed.inReplyTo && env.inReplyTo) parsed.inReplyTo = env.inReplyTo;

        const messageId =
          stripBrackets(parsed.messageId) ||
          stripBrackets(env?.messageId) ||
          `imap-${IMAP_USER}-${stateName}-${uid}`;
        const fromArr = addrList(parsed.from);

        // ── Duplikat- und Own-Outbound-Logik ──────────────────────────────
        // SENT-Folder: alle Mails sind "outbound_manual". Wenn die Message-ID
        //              bereits via v2_event_emails archiviert ist, ist es eine
        //              Maestro-eigene Mail (Resend) — überspringen.
        // INBOX-Folder: Mails mit from=info@events-storia.de sind in 99% der
        //              Fälle IONOS-Kopien eigener Outbound-Mails. Wenn auch
        //              die Message-ID in v2_event_emails liegt → skip.
        //              Wenn nicht → suspicious (gefälschter Header?) →
        //              speichern, aber sofort verstecken.
        let suspiciousOwnFrom = false;
        if (direction === "outbound_manual") {
          if (await existsInOutboundArchive(messageId)) {
            skippedDup += 1;
            maxUid = Math.max(maxUid, uid);
            await supabase
              .from("imap_sync_state")
              .update({ last_uid: maxUid, last_sync_at: new Date().toISOString() })
              .eq("folder_name", stateName);
            continue;
          }
        } else {
          // INBOX-style
          if (isOwnOutbound(fromArr[0]?.email)) {
            if (await existsInOutboundArchive(messageId)) {
              skippedOwn += 1;
              maxUid = Math.max(maxUid, uid);
              await supabase
                .from("imap_sync_state")
                .update({ last_uid: maxUid, last_sync_at: new Date().toISOString() })
                .eq("folder_name", stateName);
              continue;
            }
            // unbekannte Mail mit Maestro-Absender → verdächtig, speichern + verstecken
            suspiciousOwnFrom = true;
          }
        }
        const toArr = addrList(parsed.to);
        const ccArr = addrList(parsed.cc);
        const replyToArr = addrList(parsed.replyTo);
        const refs = parsed.references
          ? Array.isArray(parsed.references)
            ? parsed.references
            : [parsed.references]
          : [];

        const rawMime = !sourceBuf
          ? `[skipped: ${rawSize} bytes — too large for inline parsing]`
          : new TextDecoder("utf-8", { fatal: false }).decode(sourceBuf);

        const attachments = isLarge ? [] : parsed.attachments ?? [];

        const { data: inserted, error: insErr } = await supabase
          .from("inbox_emails")
          .upsert(
            {
              message_id: messageId,
              raw_mime: rawMime,
              raw_size_bytes: rawSize,
              imap_uid: uid,
              imap_folder: folderPath,
              direction,
              imap_status: "present",
              from_email: fromArr[0]?.email ?? null,
              from_name: fromArr[0]?.name ?? null,
              to_emails: toArr.map((a) => a.email),
              cc_emails: ccArr.map((a) => a.email),
              reply_to_email: replyToArr[0]?.email ?? null,
              subject: parsed.subject ?? null,
              in_reply_to: stripBrackets(parsed.inReplyTo),
              references_headers: refs.map((r: string) => stripBrackets(r)).filter(Boolean),
              body_text: parsed.text ?? null,
              body_html: typeof parsed.html === "string" ? parsed.html : null,
              has_attachments: (parsed.attachments?.length ?? 0) > 0,
              attachment_count: parsed.attachments?.length ?? 0,
              date_sent: parsed.date ? new Date(parsed.date).toISOString() : null,
              date_received: meta.internalDate
                ? new Date(meta.internalDate as any).toISOString()
                : new Date().toISOString(),
              is_hidden: suspiciousOwnFrom ? true : false,
              hidden_reason: suspiciousOwnFrom ? "suspicious_own_from" : null,
              hidden_at: suspiciousOwnFrom ? new Date().toISOString() : null,
              status_history: [
                { status: "present", folder: folderPath, at: new Date().toISOString() },
              ],
            },
            { onConflict: "message_id", ignoreDuplicates: true },
          )
          .select("id")
          .maybeSingle();

        if (insErr) {
          console.error(`Insert failed UID ${uid}:`, insErr.message);
        } else if (inserted?.id && attachments.length > 0) {
          await uploadAttachments(inserted.id, attachments);
        }

        // Sender-Blocklist Check: nur für inbound (outbound_manual ist eigener Versand)
        if (direction === "inbound" && inserted?.id && fromArr[0]?.email) {
          try {
            const fromLower = fromArr[0].email.toLowerCase();
            const { data: blocked } = await supabase
              .from("email_sender_blocklist")
              .select("from_email")
              .eq("from_email", fromLower)
              .maybeSingle();
            if (blocked) {
              await supabase
                .from("inbox_emails")
                .update({
                  is_hidden: true,
                  hidden_reason: "sender_blocklisted",
                  hidden_at: new Date().toISOString(),
                })
                .eq("id", inserted.id);
            }
          } catch (e) {
            console.error("blocklist check failed:", (e as Error).message);
          }
        }

        // Match gegen Event-Filter (fire-and-forget, Fehler dürfen Sync nicht blocken)
        if (inserted?.id) {
          try {
            await fetch(`${SUPABASE_URL}/functions/v1/match-email-to-events`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${SERVICE_ROLE}`,
              },
              body: JSON.stringify({ email_id: inserted.id }),
            });
          } catch (e) {
            console.error("match invoke failed:", (e as Error).message);
          }

          // KI-Mapping-Vorschlag (fire-and-forget, blockiert Sync nicht)
          try {
            void fetch(`${SUPABASE_URL}/functions/v1/suggest-email-mapping`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${SERVICE_ROLE}`,
              },
              body: JSON.stringify({ email_id: inserted.id }),
            });
          } catch (e) {
            console.error("suggest invoke failed:", (e as Error).message);
          }
        }

        processed += 1;
        maxUid = Math.max(maxUid, uid);
        // inkrementell persistieren, damit ein CPU-Timeout nicht den Fortschritt verliert
        await supabase
          .from("imap_sync_state")
          .update({ last_uid: maxUid, last_sync_at: new Date().toISOString() })
          .eq("folder_name", stateName);
      } catch (e) {
        console.error(`Mail UID ${uid} failed:`, e);
        maxUid = Math.max(maxUid, uid);
      }
    }
  } finally {
    lock.release();
  }

  if (maxUid > lastUid) {
    await supabase
      .from("imap_sync_state")
      .update({
        last_uid: maxUid,
        last_sync_at: new Date().toISOString(),
        last_error: null,
        imap_folder_path: folderPath,
      })
      .eq("folder_name", stateName);
  } else {
    await supabase
      .from("imap_sync_state")
      .update({
        last_sync_at: new Date().toISOString(),
        imap_folder_path: folderPath,
      })
      .eq("folder_name", stateName);
  }

  return { folder: `${stateName}(${folderPath})`, processed, skippedOwn, skippedDup, maxUid };
}

async function phaseB(client: ImapFlow): Promise<{ moved: number; deleted: number } | null> {
  const state = await getSyncState("INBOX");
  const last = state.last_full_reconcile_at
    ? new Date(state.last_full_reconcile_at).getTime()
    : 0;
  if (Date.now() - last < RECONCILE_INTERVAL_MS) return null;

  // 1. UIDs im Postfach
  const inboxLock = await client.getMailboxLock("INBOX");
  let presentUids: number[] = [];
  try {
    const result = await client.search({ all: true }, { uid: true });
    presentUids = (result as number[]) ?? [];
  } finally {
    inboxLock.release();
  }
  const presentSet = new Set(presentUids);

  // 2. DB-Reihen mit Folder=INBOX, status=present
  const { data: dbRows } = await supabase
    .from("inbox_emails")
    .select("id, message_id, imap_uid")
    .eq("imap_folder", "INBOX")
    .eq("imap_status", "present");

  const archivFolder = await tryFolders(client, ["Archiv", "INBOX.Archiv", "Archive"]);
  const trashFolder = await tryFolders(client, ["Trash", "INBOX.Trash", "Papierkorb", "INBOX.Papierkorb"]);

  let moved = 0;
  let deleted = 0;

  for (const row of dbRows ?? []) {
    if (row.imap_uid && presentSet.has(Number(row.imap_uid))) continue;
    if (!row.message_id) continue;

    let foundFolder: string | null = null;
    if (archivFolder && (await findByMessageId(client, archivFolder, row.message_id))) {
      foundFolder = archivFolder;
    } else if (trashFolder && (await findByMessageId(client, trashFolder, row.message_id))) {
      foundFolder = trashFolder;
    }

    if (foundFolder) {
      await supabase.rpc("append_email_status_history", {
        p_email_id: row.id,
        p_new_status: "moved",
        p_folder: foundFolder,
      });
      moved += 1;
    } else {
      await supabase.rpc("append_email_status_history", {
        p_email_id: row.id,
        p_new_status: "deleted_on_server",
        p_folder: null,
      });
      deleted += 1;
    }
  }

  await supabase
    .from("imap_sync_state")
    .update({ last_full_reconcile_at: new Date().toISOString() })
    .eq("folder_name", "INBOX");

  return { moved, deleted };
}

/**
 * Drafts werden anders synchronisiert als INBOX/SENT:
 * - Drafts sind veränderlich. Ihre IMAP-UID ändert sich beim Bearbeiten.
 * - Identifikation über draft_uid_key = `DRAFTS:{folder}:{uid}`.
 * - Bei jedem Lauf: komplette UID-Liste vom Server holen, mit DB abgleichen.
 * - Neu/geändert: upsert. Verschwunden: imap_status='deleted_on_server'.
 */
async function phaseDrafts(
  client: ImapFlow,
  folderPath: string,
): Promise<{ folder: string; processed: number; updated: number; deleted: number }> {
  let processed = 0;
  let updated = 0;
  let removed = 0;

  const lock = await client.getMailboxLock(folderPath);
  let presentUids: number[] = [];
  try {
    const result = await client.search({ all: true }, { uid: true });
    presentUids = (result as number[]) ?? [];
  } finally {
    lock.release();
  }
  const presentSet = new Set(presentUids);

  // Bestehende Drafts in DB
  const { data: dbRows } = await supabase
    .from("inbox_emails")
    .select("id, imap_uid, draft_uid_key, imap_status")
    .eq("direction", "draft")
    .eq("imap_folder", folderPath);

  const dbByUid = new Map<number, { id: string; status: string }>();
  for (const r of (dbRows ?? []) as any[]) {
    if (r.imap_uid != null) {
      dbByUid.set(Number(r.imap_uid), { id: r.id, status: r.imap_status });
    }
  }

  // 1. UIDs auf Server, aber nicht (oder als deleted) in DB → fetch & upsert
  const toFetch: number[] = [];
  for (const uid of presentUids) {
    const row = dbByUid.get(uid);
    if (!row) toFetch.push(uid);
    else if (row.status !== "present") toFetch.push(uid);
  }
  // Begrenzung: nicht mehr als MAX_DRAFTS_PER_RUN frisch fetchen
  const toFetchSlice = toFetch.slice(0, MAX_DRAFTS_PER_RUN);

  if (toFetchSlice.length > 0) {
    const fetchLock = await client.getMailboxLock(folderPath);
    try {
      for (const uid of toFetchSlice) {
        try {
          const meta = await client.fetchOne(
            String(uid),
            { uid: true, internalDate: true, envelope: true, size: true, source: true },
            { uid: true },
          );
          if (!meta) continue;
          const sourceBuf = (meta.source as Uint8Array) ?? null;
          let parsed: any = {};
          if (sourceBuf) {
            parsed = await simpleParser(sourceBuf, {
              skipImageLinks: true,
              skipHtmlToText: true,
              skipTextToHtml: true,
            });
          }
          const env = meta.envelope ?? {};
          if (!parsed.from && env.from) parsed.from = env.from;
          if (!parsed.to && env.to) parsed.to = env.to;
          if (!parsed.cc && env.cc) parsed.cc = env.cc;
          if (!parsed.subject && env.subject) parsed.subject = env.subject;
          if (!parsed.messageId && env.messageId) parsed.messageId = env.messageId;
          if (!parsed.date && env.date) parsed.date = env.date;

          const draftKey = `DRAFTS:${folderPath}:${uid}`;
          const fromArr = addrList(parsed.from);
          const toArr = addrList(parsed.to);
          const ccArr = addrList(parsed.cc);
          const replyToArr = addrList(parsed.replyTo);
          const refs = parsed.references
            ? Array.isArray(parsed.references) ? parsed.references : [parsed.references]
            : [];
          const rawSize = Number(meta.size ?? sourceBuf?.length ?? 0);
          const rawMime = sourceBuf
            ? new TextDecoder("utf-8", { fatal: false }).decode(sourceBuf)
            : "";
          // Drafts ohne stabile Message-ID: surrogate
          const messageId = stripBrackets(parsed.messageId) || `draft-${IMAP_USER}-${folderPath}-${uid}`;

          // Upsert über draft_uid_key (uniq), nicht über message_id
          const existing = dbByUid.get(uid);
          const payload = {
            message_id: messageId,
            draft_uid_key: draftKey,
            raw_mime: rawMime,
            raw_size_bytes: rawSize,
            imap_uid: uid,
            imap_folder: folderPath,
            direction: "draft",
            imap_status: "present",
            from_email: fromArr[0]?.email ?? IMAP_USER.toLowerCase(),
            from_name: fromArr[0]?.name ?? null,
            to_emails: toArr.map((a) => a.email),
            cc_emails: ccArr.map((a) => a.email),
            reply_to_email: replyToArr[0]?.email ?? null,
            subject: parsed.subject ?? null,
            in_reply_to: stripBrackets(parsed.inReplyTo),
            references_headers: refs.map((r: string) => stripBrackets(r)).filter(Boolean),
            body_text: parsed.text ?? null,
            body_html: typeof parsed.html === "string" ? parsed.html : null,
            has_attachments: (parsed.attachments?.length ?? 0) > 0,
            attachment_count: parsed.attachments?.length ?? 0,
            date_sent: parsed.date ? new Date(parsed.date).toISOString() : null,
            date_received: meta.internalDate
              ? new Date(meta.internalDate as any).toISOString()
              : new Date().toISOString(),
            is_hidden: false,
            updated_at: new Date().toISOString(),
          };
          if (existing) {
            const { error } = await supabase
              .from("inbox_emails")
              .update(payload)
              .eq("id", existing.id);
            if (!error) updated += 1;
          } else {
            const { error } = await supabase
              .from("inbox_emails")
              .upsert(payload, { onConflict: "draft_uid_key", ignoreDuplicates: false });
            if (!error) processed += 1;
          }
        } catch (e) {
          console.error(`Draft UID ${uid} failed:`, (e as Error).message);
        }
      }
    } finally {
      fetchLock.release();
    }
  }

  // 2. UIDs in DB als 'present', aber nicht mehr auf Server → deleted_on_server
  for (const [uid, row] of dbByUid) {
    if (row.status !== "present") continue;
    if (presentSet.has(uid)) continue;
    await supabase
      .from("inbox_emails")
      .update({
        imap_status: "deleted_on_server",
        status_changed_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    removed += 1;
  }

  await supabase
    .from("imap_sync_state")
    .update({
      last_sync_at: new Date().toISOString(),
      last_error: null,
      imap_folder_path: folderPath,
    })
    .eq("folder_name", "DRAFTS");

  return { folder: `DRAFTS(${folderPath})`, processed, updated, deleted: removed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const diagnose = url.searchParams.get("diagnose") === "1";

  // Der ?diagnose=1-Zweig leakt Ordnerliste + Betreff/Absender der letzten
  // Mails jedes Ordners. imap-sync selbst bleibt verify_jwt=false (Cron-Job
  // ruft ohne Auth-Header auf) — der reguläre Sync-Betrieb ist davon NICHT
  // betroffen. Nur der Debug-Zweig wird hinter ein eigenes Secret gelegt.
  if (diagnose) {
    const diagnoseSecret = Deno.env.get("IMAP_SYNC_DIAGNOSE_SECRET");
    const providedSecret = req.headers.get("x-webhook-secret");
    if (!diagnoseSecret || providedSecret !== diagnoseSecret) {
      return new Response(
        JSON.stringify({ ok: false, error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
  }

  let client: ImapFlow | null = null;
  try {
    client = new ImapFlow({
      host: IMAP_HOST,
      port: IMAP_PORT,
      secure: true,
      auth: { user: IMAP_USER, pass: IMAP_PASSWORD },
      logger: false,
    });
    await client.connect();

    if (diagnose) {
      const list = await client.list();
      const folders: any[] = [];
      for (const mb of list) {
        try {
          const lock = await client.getMailboxLock(mb.path);
          try {
            const status = await client.status(mb.path, { messages: true, uidNext: true, uidValidity: true });
            // Latest 3 messages by date
            const latest: any[] = [];
            try {
              const total = (status as any).messages || 0;
              if (total > 0) {
                const start = Math.max(1, total - 2);
                for await (const msg of client.fetch(`${start}:*`, { envelope: true, uid: true, internalDate: true })) {
                  latest.push({
                    uid: msg.uid,
                    date: msg.internalDate,
                    subject: msg.envelope?.subject,
                    from: msg.envelope?.from?.[0]?.address,
                  });
                }
              }
            } catch (_) { /* ignore */ }
            folders.push({
              path: mb.path,
              flags: Array.from(mb.flags || []),
              specialUse: mb.specialUse,
              messages: Number((status as any).messages ?? 0),
              uidNext: Number((status as any).uidNext ?? 0),
              uidValidity: String((status as any).uidValidity ?? ""),
              latest: latest.map((l) => ({ ...l, uid: Number(l.uid) })),
            });
          } finally {
            lock.release();
          }
        } catch (e) {
          folders.push({ path: mb.path, error: (e as Error).message });
        }
      }
      return new Response(
        JSON.stringify({ ok: true, diagnose: true, folders }, null, 2),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
      );
    }

    // Alle Folder erkennen — KI-Mail-Assistent (IONOS) sortiert in Subfolder.
    // Sent wird per specialUse=\Sent oder Namensheuristik gefunden.
    const list = await client.list();
    const inboxFolders = new Set<string>(["INBOX"]);
    let sentFolderPath: string | null = null;
    let draftsFolderPath: string | null = null;
    const SENT_NAME_CANDIDATES = [
      "Sent",
      "INBOX.Sent",
      "INBOX/Sent",
      "Gesendete Objekte",
      "INBOX.Gesendete Objekte",
      "INBOX/Gesendete Objekte",
      "Gesendet",
      "INBOX.Gesendet",
      "INBOX/Gesendet",
      "Sent Items",
      "INBOX.Sent Items",
    ];
    const DRAFTS_NAME_CANDIDATES = [
      "Drafts",
      "INBOX.Drafts",
      "INBOX/Drafts",
      "Entwürfe",
      "INBOX.Entwürfe",
      "INBOX/Entwürfe",
      "Entwurf",
    ];
    // 1. Pass: \Sent specialUse hat Vorrang
    for (const mb of list) {
      const su = (mb as any).specialUse;
      if (su === "\\Sent" && mb.path) {
        sentFolderPath = mb.path;
      }
      if (su === "\\Drafts" && mb.path) {
        draftsFolderPath = mb.path;
      }
    }
    // 2. Pass: Namens-Match
    if (!sentFolderPath) {
      for (const mb of list) {
        if (!mb.path) continue;
        if (SENT_NAME_CANDIDATES.includes(mb.path)) {
          sentFolderPath = mb.path;
          break;
        }
      }
    }
    if (!draftsFolderPath) {
      for (const mb of list) {
        if (!mb.path) continue;
        if (DRAFTS_NAME_CANDIDATES.includes(mb.path)) {
          draftsFolderPath = mb.path;
          break;
        }
      }
    }

    for (const mb of list) {
      const p = mb.path;
      if (!p) continue;
      // Sent nicht doppelt im inbox-Pool
      if (sentFolderPath && p === sentFolderPath) continue;
      if (draftsFolderPath && p === draftsFolderPath) continue;
      if (p === "INBOX" || p.startsWith("INBOX/") || p.startsWith("INBOX.")) {
        const lower = p.toLowerCase();
        if (
          lower.includes("trash") ||
          lower.includes("papierkorb") ||
          lower.includes("archiv") ||
          lower.includes("archive") ||
          lower.includes("sent") ||
          lower.includes("gesendet") ||
          lower.includes("drafts") ||
          lower.includes("entwürfe") ||
          lower.includes("entwurf") ||
          lower.includes("spam") ||
          lower.includes("junk")
        ) continue;
        inboxFolders.add(p);
      }
    }

    const phaseAResults: any[] = [];
    for (const f of inboxFolders) {
      try {
        // INBOX-Folder: kanonisch eigener stateName = Pfad (für Subfolder),
        //              Pfad = tatsächlicher Mailbox-Path, direction = inbound
        const r = await phaseA(client, f, f, "inbound");
        phaseAResults.push(r);
      } catch (e) {
        const msg = (e as Error).message ?? String(e);
        console.error(`phaseA(${f}) failed:`, msg);
        try { await setSyncError(f, msg); } catch (_) { /* ignore */ }
        phaseAResults.push({ folder: f, error: msg });
      }
    }

    // SENT-Folder synchen (kanonischer State-Name 'SENT')
    if (sentFolderPath) {
      try {
        const r = await phaseA(client, "SENT", sentFolderPath, "outbound_manual");
        phaseAResults.push(r);
      } catch (e) {
        const msg = (e as Error).message ?? String(e);
        console.error(`phaseA(SENT/${sentFolderPath}) failed:`, msg);
        try { await setSyncError("SENT", msg); } catch (_) { /* ignore */ }
        phaseAResults.push({ folder: `SENT(${sentFolderPath})`, error: msg });
      }
    } else {
      phaseAResults.push({ folder: "SENT", error: "Sent-Folder nicht gefunden" });
    }

    // DRAFTS-Folder synchen (full-list, da Drafts veränderlich sind)
    if (draftsFolderPath) {
      try {
        const r = await phaseDrafts(client, draftsFolderPath);
        phaseAResults.push(r);
      } catch (e) {
        const msg = (e as Error).message ?? String(e);
        console.error(`phaseDrafts(${draftsFolderPath}) failed:`, msg);
        try { await setSyncError("DRAFTS", msg); } catch (_) { /* ignore */ }
        phaseAResults.push({ folder: `DRAFTS(${draftsFolderPath})`, error: msg });
      }
    } else {
      phaseAResults.push({ folder: "DRAFTS", error: "Drafts-Folder nicht gefunden" });
    }

    const b = await phaseB(client);

    return new Response(
      JSON.stringify({
        ok: true,
        phaseA: phaseAResults,
        phaseB: b,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
    );
  } catch (e) {
    // imapflow meldet nur "Command failed" — die eigentliche Ursache steht in
    // responseText / authenticationFailed. Ohne die ist der Fehler nicht deutbar.
    const ie = e as { message?: string; responseText?: string; authenticationFailed?: boolean; serverResponseCode?: string; code?: string };
    const msg = [
      ie.message ?? String(e),
      ie.authenticationFailed ? "Anmeldung am Postfach abgelehnt" : null,
      ie.responseText ? `Server: ${ie.responseText}` : null,
      ie.serverResponseCode ? `[${ie.serverResponseCode}]` : null,
      ie.code ? `(${ie.code})` : null,
    ].filter(Boolean).join(" — ");
    console.error("imap-sync error:", msg);
    try {
      await setSyncError("INBOX", msg);
    } catch (_) { /* ignore */ }
    return new Response(
      JSON.stringify({ ok: false, error: msg }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
    );
  } finally {
    try {
      await client?.logout();
    } catch (_) {
      try { client?.close(); } catch (_) { /* ignore */ }
    }
  }
});
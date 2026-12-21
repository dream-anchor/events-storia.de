# Kaufbeleg for online voucher purchases

## Decision needed before building

Checked in code and data (state `c0901bc7`): since the switch `GUTSCHEIN_MAESTRO` was set to "an", a voucher purchase is handed to MAESTRO and never reaches `handleVoucherPayment`. On that route the shop sends no email, creates no PDF and never learns the real voucher code. The last four paid vouchers (17.–21.12.) all went this way. `handleVoucherPayment` now only runs when a purchase comes from the old form with a recipient email, or when the switch is off.

So the change as scoped (item 1) would reach almost no new buyer. Options:

```text
A  As scoped: Kaufbeleg only for vouchers the shop issues itself (handleVoucherPayment).
   MAESTRO purchases get nothing from the shop.
B  A plus: for MAESTRO purchases the shop sends a separate short mail with the Kaufbeleg.
   It cannot show the voucher code (the shop does not have it); it would show the
   order number instead. Touches the MAESTRO branch of the webhook.
C  A now; the Kaufbeleg for MAESTRO purchases is produced in MAESTRO (outside this project).
```

The plan below is option A, exactly as requested. B would add one step (marked "only with B").

## What the buyer gets

- The existing voucher mail to the buyer carries a second attachment: `STORIA-Kaufbeleg-GS-26-00001.pdf`. One added sentence in the German and in the English block of the mail points to it ("Sie"). The mail to a gift recipient stays without receipt.
- The PDF, German, one A4 page:
  - STORIA logo at the top (the existing `storia-logo.png`, embedded in the PDF, no download at send time)
  - title "Kaufbeleg Gutschein", receipt number, date of payment (Berlin time)
  - issuer: Speranza GmbH, STORIA, Karlstraße 47a, 80333 München, phone, mail
  - buyer name (falls back to the buyer's email if no name was given)
  - voucher code, voucher value in EUR
  - payment method "Online (Stripe)" and the Stripe payment reference (`pi_…`)
  - the note, verbatim: "Mehrzweck-Gutschein gemäß § 3 Abs. 15 UStG. Die Umsatzsteuer entsteht erst bei Einlösung; über die eingelöste Leistung erhalten Sie dann eine Rechnung."
  - no VAT rate, no VAT amount, no net/gross split, nowhere
- No LexOffice call. The voucher PDF itself is not touched.

## Receipt number

- Scheme `GS-JJ-NNNNN`, e.g. `GS-26-00001`: two-digit year of the payment date (Berlin), five-digit counter starting at 1 each year, without gaps.
- Race-safe: a new database function `voucher_assign_receipt_number(voucher_id)` does everything in one transaction:
  1. locks the voucher row;
  2. if it already has a number, returns that number unchanged;
  3. refuses unless status is `paid` or `redeemed`;
  4. raises the counter row for ('GS', year) in the existing `order_number_sequences` table (insert-or-increment; the row lock makes concurrent callers wait in line);
  5. writes the number onto the voucher and returns it.
  Because counter and voucher change in the same transaction, a failure rolls both back, so no number is lost or issued twice. A unique index on `vouchers.receipt_number` is the last line of defence.
- Callable only with the service role (execute revoked from public, anon, authenticated).

## Migration

`supabase/migrations/20261222100000_voucher_kaufbeleg.sql`, additive only:

```text
vouchers.receipt_number            text  NULL, unique
vouchers.receipt_pdf_path          text  NULL   (path in private storage)
vouchers.receipt_issued_at         timestamptz NULL
vouchers.receipt_email_sent_at     timestamptz NULL  (send marker)
vouchers.stripe_payment_intent_id  text  NULL   (payment reference shown on the receipt)
function voucher_assign_receipt_number(uuid) returns text
```

No backfill: existing vouchers keep all five fields empty.

Storage: new private bucket `voucher-receipts` (no public access, no read rules for browsers; only backend functions read and write). Path `<year>/GS-26-00001.pdf`.

## Idempotency (Stripe retries)

Inside `handleVoucherPayment` only:

1. The step "pending → paid" becomes a conditional update (`… where status = 'pending'`, returning the row). Only one delivery wins; a second or parallel delivery gets zero rows and stops before any code, number, PDF or mail. Today's check reads first and writes later, so two parallel deliveries could both pass.
2. The winner then asks for the receipt number (the function returns the same number on any repeat), builds the PDF, stores it under the fixed path (overwrite allowed, same content), saves path and `stripe_payment_intent_id`.
3. Mail is sent once by the winner; on success `receipt_email_sent_at` is set.
4. If anything in the receipt step fails, the voucher mail still goes out without the receipt, the error is logged and reported through the existing error reporting, and `receipt_email_sent_at` stays empty. The webhook never retries the mail by itself (no risk of a second voucher mail); the receipt is then sent with the function below.

## (Re)send and test run

New backend function `send-voucher-receipt`, callable only with the service-role key or by a signed-in admin (same check as `send-gift-invoice-email`, `_shared/serviceOrRole.ts`).

Input: `voucher_id`, optional `test_recipient` (email), optional `dry_run`, optional `force`.

- Refuses with a clear German message when: voucher unknown; status not `paid`/`redeemed`; voucher is managed by MAESTRO (placeholder code, the shop has no real code); receipt already sent and `force` not set.
- `dry_run`: sends nothing, writes nothing; returns what would be sent (recipient present yes/no, subject, receipt number or "not yet assigned", file name, PDF size).
- `test_recipient`: mail goes only to that address, no BCC, subject prefixed "[TEST] ", and nothing is written. If the voucher has no receipt number yet, the test PDF shows "GS-26-MUSTER" and a visible "MUSTER" mark, so no real number is used up by a test.
- Real send (neither flag): assigns the number if missing, stores the PDF, mails only the Kaufbeleg (bilingual short text, German first) to the buyer with BCC as in the voucher mail, then sets `receipt_email_sent_at` by a conditional update so two parallel calls cannot both send.
- Nothing in this change calls the function. Existing customers get nothing; the two shop-issued paid vouchers (July, 9 Dec) and the four MAESTRO ones stay untouched.

## Files

```text
new   supabase/migrations/20261222100000_voucher_kaufbeleg.sql
new   supabase/functions/_shared/voucherReceipt.ts        receipt data, number format, blockers, PDF (pdf-lib), mail text
new   supabase/functions/_shared/storiaLogoPng.ts         logo as embedded constant, generated from public/storia-logo.png
new   supabase/functions/_shared/voucherReceipt_test.ts
new   supabase/functions/send-voucher-receipt/index.ts
edit  supabase/functions/handle-stripe-webhook/index.ts   handleVoucherPayment + one sentence in the buyer block of buildVoucherEmailHtml
edit  supabase/config.toml                                block for send-voucher-receipt (verify_jwt = false, check in code)
auto  src/integrations/supabase/types.ts, drizzle/migrations/*   regenerated by the migration
```

Not touched: `voucher-pdf.ts`, `create-voucher-checkout`, `gutscheinMaestro.ts`, gift basket flows, every other webhook branch, the admin screens, LexOffice.

Only with B: one added call in the MAESTRO branch of the webhook and a number/receipt without voucher code.

## Technical details

- Issuer data: name, address, phone and mail from `getTenantConfig` (`_shared/tenant.ts`), the same source the mails use. Register number and VAT ID are empty in `tenants`; the only place they exist is the Kostenübernahme template (HRB 209637, DE296024880).
- Amount formatted with the existing `formatEuroDE`.
- `stripe_payment_intent_id` comes from `session.payment_intent` in the webhook; the resend function reads it from the row and, if empty (older vouchers), looks it up once from the Stripe session.
- Tests (Deno): number format and year boundary in Berlin time; receipt content contains the verbatim note and none of "%", "netto", "brutto", "MwSt"; blockers; test send writes nothing and has no BCC; a real send after a test send still works; PDF smoke test (one page, logo embedded).
- Rollout after approval: bucket, migration, then deploy `handle-stripe-webhook` and `send-voucher-receipt`. No function is called, no mail sent. First live check is your own test run with `test_recipient`.

## Open points (assumptions used unless you say otherwise)

1. Route question above: A.
2. Footer of the receipt shows "Amtsgericht München HRB 209637" but no USt-IdNr., to keep every tax reference off the document. Say so if the VAT ID should appear as company data.
3. Receipt PDF in German only; the mail stays bilingual as all customer mails.
4. Admin only (not staff) may trigger the resend.

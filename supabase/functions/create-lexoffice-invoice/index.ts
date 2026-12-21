import { deliveryDistanceLabel } from '../_shared/cateringPricing.ts';
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from '../_shared/cors.ts';
import { isEventPackageItem, packageInvoiceLines } from '../_shared/eventVatSplit.ts';
import { cateringItemVatPercent } from '../_shared/vatRules.ts';
import { claimGiftInvoice, GIFT_INVOICE_CLAIM_HEADER, isInvoiceClaimToken, loadGiftInvoiceRequest, releaseGiftInvoiceClaim, saveGiftInvoiceId } from '../_shared/giftInvoice.ts';
import { sendGiftOperatorAlert } from '../_shared/giftAlert.ts';
import { checkServiceOrRole } from '../_shared/serviceOrRole.ts';



interface OrderItem {
  id: string;
  name: string;
  name_en?: string;
  quantity: number;
  price: number;
  /** Optional: Steuersatz dieser Position (Default: Speisen 7, Chafing-Leihgerät 19, vatRules.ts). Geschenkkörbe: Satz je Anteil. */
  taxRatePercentage?: number;
  /** Optional: Event-Paket auch ohne ID-Präfix `event-` (z. B. Angebots-Zahlweg). */
  isEventPackage?: boolean;
}

interface BillingAddress {
  name: string;
  street: string;
  zip: string;
  city: string;
  country: string;
}

interface InvoiceRequest {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  companyName?: string;
  billingAddress: BillingAddress;
  items: OrderItem[];
  subtotal: number;
  deliveryCost: number;
  minimumOrderSurcharge: number;
  distanceKm?: number;
  grandTotal: number;
  isPickup: boolean;
  // Document type - 'quotation' for unpaid, 'invoice' for paid orders
  documentType?: 'quotation' | 'invoice';
  isPaid?: boolean;
  // Additional order details for document
  desiredDate?: string;
  desiredTime?: string;
  deliveryAddress?: string;
  notes?: string;
  paymentMethod?: 'invoice' | 'stripe';
  /** Optional: 'gift_basket' = Bestellung aus gift_orders (Geschenkkorb-Shop). Ohne Angabe: Catering/Event wie bisher. */
  orderType?: 'gift_basket';
  /** Optional: Steuersatz der Lieferung (Default 19). Catering-Webhook: 7 bei reiner Speisenlieferung (vatRules.ts). */
  deliveryTaxRatePercentage?: number;
}

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[LEXOFFICE] ${step}${detailsStr}`);
};

// Round to 2 decimal places for currency values (LexOffice requires max 4 decimals)
const roundCurrency = (value: number): number => Math.round(value * 100) / 100;

// Map country name/code to ISO 3166-1 alpha-2 for LexOffice
const mapCountryCode = (country: string | undefined): string => {
  if (!country) return 'DE';
  const c = country.trim().toLowerCase();
  const map: Record<string, string> = {
    'deutschland': 'DE', 'germany': 'DE', 'de': 'DE',
    'österreich': 'AT', 'austria': 'AT', 'at': 'AT',
    'schweiz': 'CH', 'switzerland': 'CH', 'ch': 'CH',
    'united kingdom': 'GB', 'uk': 'GB', 'gb': 'GB', 'england': 'GB',
    'frankreich': 'FR', 'france': 'FR', 'fr': 'FR',
    'italien': 'IT', 'italy': 'IT', 'it': 'IT',
    'niederlande': 'NL', 'netherlands': 'NL', 'nl': 'NL',
    'spanien': 'ES', 'spain': 'ES', 'es': 'ES',
    'usa': 'US', 'united states': 'US', 'us': 'US',
  };
  return map[c] || (c.length === 2 ? c.toUpperCase() : 'DE');
};

// Format date for German display (DD.MM.YYYY)
const formatDateDE = (dateStr: string): string => {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  return `${day}.${month}.${year}`;
};

// Generate order number using database sequence
// Format: EVT-BUCHUNG-DD-MM-YYYY-XXX (Events) or CAT-BESTELLUNG-DD-MM-YYYY-XXX (Catering)
// Note: Shop orders are always Stripe-paid, so we use CAT-BESTELLUNG (not CAT-ANGEBOT)
const generateOrderNumber = async (
  supabase: any, 
  _isInvoice: boolean, // kept for API compatibility
  isEventBooking: boolean,
  date: Date
): Promise<string> => {
  // Event-Pakete: EVT-BUCHUNG
  // Catering: CAT-BESTELLUNG (Shop orders are always Stripe-paid)
  const prefix = isEventBooking ? 'EVT-BUCHUNG' : 'CAT-BESTELLUNG';
  
  const year = date.getFullYear();
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  
  try {
    // Get next number from sequence using raw query (RPC typing issue)
    const { data, error } = await supabase.rpc('get_next_order_number', {
      p_prefix: prefix,
      p_year: year
    } as any);
    
    if (error) {
      logStep('Error getting next order number, using fallback', { error: error.message });
      // Fallback: use timestamp-based number
      const fallbackNum = Math.floor(Date.now() / 1000) % 1000 + 100;
      return `${prefix}-${day}-${month}-${year}-${fallbackNum}`;
    }
    
    const sequenceNum = data || 100;
    return `${prefix}-${day}-${month}-${year}-${sequenceNum}`;
  } catch (err) {
    logStep('Exception getting next order number', { error: String(err) });
    const fallbackNum = Math.floor(Date.now() / 1000) % 1000 + 100;
    return `${prefix}-${day}-${month}-${year}-${fallbackNum}`;
  }
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Zugriff: nur Service-Role-Schlüssel (Webhook, Sweep) oder angemeldete Mitarbeitende des Admin-Bereichs
  // (verify_jwt = false, Prüfung hier im Code). Geschenkkorb-Rechnungen zusätzlich nur Service-Role/Admin (siehe unten).
  const accessClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
  const access = await checkServiceOrRole(req, accessClient, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', ['admin', 'staff']);
  if (!access.ok) {
    return new Response(
      JSON.stringify({ success: false, error: access.error }),
      { status: access.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const lexofficeApiKey = Deno.env.get('LEXOFFICE_API_KEY');
  
  // Graceful degradation if API key not configured
  if (!lexofficeApiKey) {
    console.warn('LEXOFFICE_API_KEY not configured - skipping document creation');
    return new Response(
      JSON.stringify({ 
        skipped: true, 
        reason: 'API key not configured',
        message: 'Lexoffice document creation skipped - API key not set'
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  // Geschenkkorb: Freigabe der selbst gesetzten Sperre, solange in LexOffice noch nichts entstanden ist
  let releaseOwnGiftClaim: (() => Promise<unknown>) | null = null;

  try {
    let body: InvoiceRequest = await req.json();
    
    // Initialize Supabase client for updating order and generating order number
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    
    // ============================================================
    // SECURITY: Verify order exists and email matches
    // Check both catering_orders AND event_bookings tables
    // ============================================================
    if (!body.orderId) {
      logStep('Security: Missing orderId in request');
      return new Response(
        JSON.stringify({ error: 'Order ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // Detect if this is an event booking
    const isEventBooking = (body.orderNumber || '').startsWith('EVT-BUCHUNG') || 
                           (body as any).isEventBooking === true;
    
    let existingOrder: { id: string; order_number?: string; booking_number?: string; customer_email: string; total_amount: number } | null = null;
    const isGiftOrder = body.orderType === 'gift_basket';
    let giftRequest: InvoiceRequest | null = null;

    // Sperr-Token von ensureGiftInvoice (Webhook/Sweep); ohne Token setzt diese Function die Sperre selbst.
    const rawClaim = req.headers.get(GIFT_INVOICE_CLAIM_HEADER);
    const givenGiftClaim: string | undefined = isGiftOrder && rawClaim ? rawClaim : undefined;
    let giftCurrentClaim: string | null = null;

    if (isGiftOrder) {
      if (access.via === 'staff') {
        return new Response(
          JSON.stringify({ success: false, error: 'Geschenkkorb-Rechnungen dürfen nur Administratoren auslösen.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (givenGiftClaim !== undefined && !isInvoiceClaimToken(givenGiftClaim)) {
        return new Response(
          JSON.stringify({ success: false, code: 'invalid_claim', error: 'Ungültiges Sperr-Token.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      // Geschenkkorb: Positionen, Mengen, Preise und Lieferkosten kommen AUSSCHLIESSLICH aus der Datenbank
      // (gift_orders + gift_order_items). Beträge aus dem Request-Body werden verworfen. Nur online bezahlte Bestellungen.
      const gift = await loadGiftInvoiceRequest(supabase, body.orderId, { claimToken: givenGiftClaim });
      if (!gift.ok) {
        logStep('Gift order rejected', { orderId: body.orderId, code: gift.code });
        return new Response(
          JSON.stringify({ success: false, code: gift.code, error: gift.error }),
          { status: gift.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      giftRequest = gift.request as unknown as InvoiceRequest;
      giftCurrentClaim = gift.currentClaim;
      existingOrder = {
        id: gift.order.id,
        order_number: gift.order.order_number,
        customer_email: gift.order.customer_email,
        total_amount: (gift.order.total_cents || 0) / 100,
      };
    }

    if (!isGiftOrder && isEventBooking) {
      const { data: eventOrder, error: eventLookupError } = await supabase
        .from('event_bookings')
        .select('id, booking_number, customer_email, total_amount')
        .eq('id', body.orderId)
        .maybeSingle();
      
      if (!eventLookupError && eventOrder) {
        existingOrder = {
          id: eventOrder.id,
          order_number: eventOrder.booking_number,
          customer_email: eventOrder.customer_email,
          total_amount: eventOrder.total_amount || 0,
        };
      }
    }
    
    if (!existingOrder && !isGiftOrder) {
      const { data: cateringOrder, error: orderLookupError } = await supabase
        .from('catering_orders')
        .select('id, order_number, customer_email, total_amount')
        .eq('id', body.orderId)
        .maybeSingle();
      
      if (!orderLookupError && cateringOrder) {
        existingOrder = cateringOrder;
      }
    }
    
    if (!existingOrder) {
      logStep('Security: Order not found in either table', { orderId: body.orderId });
      return new Response(
        JSON.stringify({ error: 'Order not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // Verify email matches to prevent unauthorized document creation
    if (existingOrder.customer_email?.toLowerCase() !== body.customerEmail?.toLowerCase()) {
      // Keine E-Mail-Adressen ins Log
      logStep('Security: Email mismatch', { orderId: body.orderId });
      return new Response(
        JSON.stringify({ error: 'Email mismatch' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    logStep('Security: Order validated', { orderId: body.orderId, orderNumber: existingOrder.order_number });
    // Geschenkkorb: ab hier gilt nur noch die aus der Datenbank gebaute Anfrage, nichts aus dem Request-Body.
    if (giftRequest) body = giftRequest;
    // ============================================================
    
    // Determine document type: default to 'quotation' for unpaid orders
    const documentType = body.documentType || 'quotation';
    const isInvoice = documentType === 'invoice';
    
    // Generate new-format order number if the old format is used
    let orderNumber = body.orderNumber;
    const isOldFormat = orderNumber.startsWith('STO-');
    
    if (isOldFormat) {
      // Generate new order number with correct format
      orderNumber = await generateOrderNumber(supabase, isInvoice, isEventBooking, new Date());
      logStep('Generated new order number', { oldNumber: body.orderNumber, newNumber: orderNumber });
      
      // Update the order in database with new order number
      if (body.orderId) {
        const { error: updateNumError } = await supabase
          .from('catering_orders')
          .update({ order_number: orderNumber })
          .eq('id', body.orderId);
        
        if (updateNumError) {
          logStep('Failed to update order number in database', { error: updateNumError });
        }
      }
    }
    
    logStep('Creating Lexoffice document', { 
      orderNumber, 
      documentType,
      isPaid: body.isPaid,
      desiredDate: body.desiredDate,
      desiredTime: body.desiredTime,
      paymentMethod: body.paymentMethod
    });

    // Step 1: Create or find contact in Lexoffice
    const contactPayload = {
      version: 0,
      roles: { customer: {} },
      ...(body.companyName ? {
        company: {
          name: body.companyName,
          contactPersons: [{
            firstName: body.customerName.split(' ')[0] || body.customerName,
            lastName: body.customerName.split(' ').slice(1).join(' ') || '',
            emailAddress: body.customerEmail,
            phoneNumber: body.customerPhone
          }]
        }
      } : {
        person: {
          firstName: body.customerName.split(' ')[0] || body.customerName,
          lastName: body.customerName.split(' ').slice(1).join(' ') || body.customerName
        }
      }),
      addresses: {
        billing: [{
          street: body.billingAddress.street || '',
          zip: body.billingAddress.zip || '',
          city: body.billingAddress.city || '',
          countryCode: mapCountryCode(body.billingAddress?.country)
        }]
      },
      emailAddresses: {
        business: [body.customerEmail]
      },
      phoneNumbers: {
        business: [body.customerPhone]
      }
    };

    logStep('Creating Lexoffice contact...');
    const contactResponse = await fetch('https://api.lexoffice.io/v1/contacts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${lexofficeApiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(contactPayload)
    });

    let contactId: string | null = null;
    
    if (contactResponse.ok) {
      const contactData = await contactResponse.json();
      contactId = contactData.id;
      logStep('Contact created', { contactId });
    } else {
      const errorText = await contactResponse.text();
      logStep('Contact creation failed (continuing without)', { 
        status: contactResponse.status, 
        error: errorText 
      });
    }

    // Step 2: Build line items
    const lineItems = [];

    // Add order items
    for (const item of body.items) {
      // Pakete (auch Gruppenreise-Pakete): mit Getränken 70 % Speisen zu 7 %, 30 % Getränke zu 19 % (wie der Checkout);
      // reine Speisen-Pakete (_shared/vatRules.ts) eine Zeile zu 7 %. Entscheidung Betreiber 27.11.2026.
      // Quelle: § 12 Abs. 2 Nr. 15 UStG ab 01.01.2026, BMF-Schreiben vom 22.12.2025
      // (Abschn. 10.1 Abs. 12 UStAE, 30-%-Getränkepauschale bei Kombiangeboten).
      // Ein ausdrücklich gesendeter Steuersatz hat Vorrang (z. B. Geschenkkörbe).
      if (item.taxRatePercentage === undefined && isEventPackageItem(item)) {
        for (const part of packageInvoiceLines({ id: item.id, name: item.name, quantity: item.quantity, price: item.price })) {
          lineItems.push({
            type: 'custom',
            name: part.name,
            quantity: part.quantity,
            unitName: 'Stück',
            unitPrice: {
              currency: 'EUR',
              grossAmount: part.grossAmount,
              taxRatePercentage: part.taxRatePercentage
            }
          });
        }
        continue;
      }
      lineItems.push({
        type: 'custom',
        name: item.name,
        quantity: item.quantity,
        unitName: 'Stück',
        unitPrice: {
          currency: 'EUR',
          // Brutto-Endpreis 1:1 übernehmen, keine Netto-Umrechnung. Ohne Angabe: Speisen 7 %, Chafing-Leihgerät 19 % (vatRules.ts).
          grossAmount: roundCurrency(item.price),
          taxRatePercentage: item.taxRatePercentage ?? cateringItemVatPercent(item.id)
        }
      });
    }

    // Add minimum order surcharge if applicable
    if (body.minimumOrderSurcharge > 0) {
      lineItems.push({
        type: 'custom',
        name: 'Mindestbestellwert-Aufschlag',
        quantity: 1,
        unitName: 'Stück',
        unitPrice: {
          currency: 'EUR',
          // Brutto-Endpreis 1:1 übernehmen (7% MwSt), keine Netto-Umrechnung.
          grossAmount: roundCurrency(body.minimumOrderSurcharge),
          taxRatePercentage: 7
        }
      });
    }

    // Add delivery cost if applicable
    if (body.deliveryCost > 0) {
      const deliveryName = body.distanceKm 
        ? `Lieferung (${deliveryDistanceLabel(body.distanceKm, body.deliveryCost, 'de')})`
        : 'Lieferung';
      
      lineItems.push({
        type: 'custom',
        name: deliveryName,
        quantity: 1,
        unitName: 'Stück',
        unitPrice: {
          currency: 'EUR',
          // Brutto-Endpreis 1:1 übernehmen, keine Netto-Umrechnung. Satz vom Aufrufer (Catering: vatRules.cateringDeliveryVatPercent,
          // 7 % bei reiner Speisenlieferung; Geschenkkörbe: gift_orders.delivery_vat_rate); ohne Angabe wie bisher 19 %.
          grossAmount: roundCurrency(body.deliveryCost),
          taxRatePercentage: body.deliveryTaxRatePercentage ?? 19
        }
      });
    }

    // Step 3: Build introduction and remark with all order details
    const buildIntroduction = (): string => {
      const lines: string[] = [];
      
      if (isInvoice) {
        lines.push('Vielen Dank für Ihre Bestellung und Zahlung bei STORIA Events!');
      } else {
        lines.push('Vielen Dank für Ihre Bestellung bei STORIA Events!');
      }
      
      lines.push('');
      
      // Delivery/Pickup date and time
      if (body.desiredDate || body.desiredTime) {
        const dateStr = body.desiredDate ? formatDateDE(body.desiredDate) : '';
        const timeStr = body.desiredTime || '';
        if (dateStr && timeStr) {
          lines.push(`📅 Termin: ${dateStr} um ${timeStr} Uhr`);
        } else if (dateStr) {
          lines.push(`📅 Datum: ${dateStr}`);
        } else if (timeStr) {
          lines.push(`🕐 Uhrzeit: ${timeStr} Uhr`);
        }
      }
      
      // Delivery address or pickup
      if (body.isPickup) {
        lines.push('📍 Abholung im Restaurant');
        lines.push('   STORIA, Karlstr. 47a, 80333 München');
      } else if (body.deliveryAddress) {
        lines.push('📍 Lieferadresse:');
        // Handle multi-line address
        const addressLines = body.deliveryAddress.split('\n').filter(l => l.trim());
        addressLines.forEach(line => {
          lines.push(`   ${line.trim()}`);
        });
      }
      
      return lines.join('\n');
    };
    
    const buildRemark = (): string => {
      const lines: string[] = [];
      
      // Order number (use the new generated number)
      lines.push(`Bestellnummer: ${orderNumber}`);
      lines.push('');
      
      // Payment method
      if (body.paymentMethod) {
        const paymentLabel = body.paymentMethod === 'stripe' 
          ? 'Per Kreditkarte/Online bezahlt' 
          : 'Auf Rechnung (Zahlungsziel: 14 Tage)';
        lines.push(`💳 Zahlungsart: ${paymentLabel}`);
        if (isInvoice && body.isPaid) {
          lines.push('✅ Status: Bereits bezahlt');
        }
        lines.push('');
      }
      
      // Customer notes (includes setup service info)
      if (body.notes && body.notes.trim()) {
        lines.push('📝 Anmerkungen des Kunden:');
        const noteLines = body.notes.split('\n').filter(l => l.trim());
        noteLines.forEach(line => {
          lines.push(`   ${line.trim()}`);
        });
        lines.push('');
      }
      
      // Billing address (if different from delivery)
      if (body.billingAddress && body.billingAddress.street) {
        const hasBillingInfo = body.billingAddress.name || body.billingAddress.street;
        if (hasBillingInfo) {
          lines.push('🧾 Rechnungsadresse:');
          if (body.billingAddress.name) {
            lines.push(`   ${body.billingAddress.name}`);
          }
          if (body.billingAddress.street) {
            lines.push(`   ${body.billingAddress.street}`);
          }
          if (body.billingAddress.zip || body.billingAddress.city) {
            lines.push(`   ${body.billingAddress.zip} ${body.billingAddress.city}`.trim());
          }
          lines.push('');
        }
      }
      
      // Document validity note
      if (!isInvoice) {
        lines.push('Dieses Angebot ist 14 Tage gültig.');
      }
      
      // Services included
      if (!isGiftOrder) {
        lines.push('');
        lines.push('ℹ️ Hinweis: Reinigung des Geschirrs ist im Preis inbegriffen.');
      }
      
      return lines.join('\n');
    };

    // Step 4: Create document (quotation or invoice)
    // LexOffice requires full ISO 8601 datetime format
    const today = new Date().toISOString();
    
    // Calculate expiration date for quotations (14 days from now)
    const expirationDate = new Date();
    expirationDate.setDate(expirationDate.getDate() + 14);
    
    // Configure document-specific settings
    const introduction = buildIntroduction();
    const remark = buildRemark();
    
    const paymentConditions = isInvoice 
      ? {
          paymentTermLabel: 'Bereits bezahlt - Vielen Dank!',
          paymentTermDuration: 0
        }
      : {
          paymentTermLabel: 'Zahlbar innerhalb von 14 Tagen nach Rechnungseingang',
          paymentTermDuration: 14
        };

    const documentPayload: Record<string, unknown> = {
      voucherDate: today,
      // Quotations require expirationDate - LexOffice needs full ISO 8601 format
      ...(documentType === 'quotation' && { 
        expirationDate: expirationDate.toISOString()
      }),
      lineItems,
      totalPrice: { currency: 'EUR' },
      // taxType 'gross' statt 'net': LexOffice rundet selbst auf Basis des Bruttopreises.
      // Bei 'net' wurden die Positionen einzeln brutto/1,07 bzw. /1,19 netto gerundet –
      // die Rechnungssumme wich dann von der bezahlten Summe ab (z. B. 564,56 € statt
      // 564,70 €). Gilt für Rechnung und Angebot (quotation) gleich.
      taxConditions: { taxType: 'gross' },
      title: isGiftOrder ? 'Rechnung' : 'Catering-Rechnung', // Shop orders are always paid via Stripe
      introduction,
      remark,
      paymentConditions
    };
    
    // Invoices require shippingConditions - add for paid orders
    if (isInvoice) {
      documentPayload.shippingConditions = {
        // LexOffice erlaubt als shippingType nur service, serviceperiod, delivery,
        // deliveryperiod, none – 'pickup' wird abgelehnt. Abholung wird deshalb ebenfalls
        // als 'delivery' gemeldet; der Abholhinweis steht unverändert in der introduction.
        shippingType: 'delivery',
        shippingDate: (() => {
          const d = body.desiredDate ? new Date(body.desiredDate + 'T12:00:00Z') : new Date();
          return d.toISOString();
        })()
      };
    }

    // Use contact ID if available, otherwise use address directly
    if (contactId) {
      documentPayload.address = { contactId };
    } else {
      documentPayload.address = {
        name: body.companyName || body.customerName,
        street: body.billingAddress.street || '',
        zip: body.billingAddress.zip || '',
        city: body.billingAddress.city || '',
        countryCode: mapCountryCode(body.billingAddress?.country)
      };
    }

    // Choose endpoint based on document type
    const endpoint = isInvoice ? 'invoices' : 'quotations';
    
    // finalize=true stellt das Dokument fest (nicht mehr änderbar). LexOffice verschickt dabei KEINE Mail;
    // der Mailversand an den Kunden läuft getrennt (z. B. send-invoice-email, Geschenkkorb: _shared/giftInvoiceMail.ts).
    // Geschenkkorb: Sperre atomar setzen bzw. das übergebene Token bestätigen, unmittelbar vor dem LexOffice-Aufruf.
    // Nur EIN Aufruf kommt hier durch; alle anderen enden mit 409, ohne dass eine zweite Rechnung entsteht.
    let giftClaim: string | null = null;
    if (isGiftOrder) {
      giftClaim = await claimGiftInvoice(supabase, body.orderId, giftCurrentClaim, givenGiftClaim);
      if (!giftClaim) {
        logStep('Gift order rejected', { orderId: body.orderId, code: 'invoice_in_progress' });
        return new Response(
          JSON.stringify({ success: false, code: 'invoice_in_progress', error: 'Für diese Bestellung wird bereits eine Rechnung erzeugt – es wird keine zweite Rechnung erstellt.' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      // Selbst gesetzte Sperre geben wir bei einem Fehlschlag wieder frei; eine übergebene verwaltet ensureGiftInvoice.
      if (givenGiftClaim === undefined) {
        const own = giftClaim;
        releaseOwnGiftClaim = async () => { await releaseGiftInvoiceClaim(supabase, body.orderId, own); };
      }
    }

    logStep(`Creating Lexoffice ${documentType}...`, { endpoint });
    const documentResponse = await fetch(`https://api.lexoffice.io/v1/${endpoint}?finalize=true`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${lexofficeApiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(documentPayload)
    });

    if (!documentResponse.ok) {
      const errorText = await documentResponse.text();
      logStep('Document creation failed', { 
        status: documentResponse.status, 
        error: errorText 
      });
      if (releaseOwnGiftClaim) { try { await releaseOwnGiftClaim(); } catch { /* Sperre verwaist nach 10 Min */ } releaseOwnGiftClaim = null; }
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: `Lexoffice API error: ${documentResponse.status}`,
          details: errorText
        }),
        { 
          status: 200, // Return 200 so order isn't marked as failed
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const documentData = await documentResponse.json();
    const documentId = documentData.id;
    logStep('Document created', { documentId, documentType });
    releaseOwnGiftClaim = null; // ab jetzt existiert die Rechnung in LexOffice: Sperre nie mehr freigeben

    // Geschenkkorb: ID nur unter der eigenen Sperre speichern. Gelingt das nicht, bleibt die Sperre dauerhaft bestehen
    // (kein Sweep erzeugt eine zweite Rechnung), der Betrieb wird alarmiert und der Aufrufer bekommt success:false.
    if (isGiftOrder && giftClaim) {
      const saved = await saveGiftInvoiceId(supabase, body.orderId, giftClaim, documentId);
      if (!saved.saved) {
        logStep('Gift invoice id NOT saved', { orderId: body.orderId, documentId, reason: saved.reason, blocked: saved.blocked });
        try {
          await sendGiftOperatorAlert(supabase, `Rechnung ${orderNumber} in LexOffice erstellt, aber nicht gespeichert`,
            `<p>Für die Geschenkkorb-Bestellung <b>${orderNumber}</b> wurde die LexOffice-Rechnung <b>${documentId}</b> erstellt, die Rechnungs-ID konnte aber nicht bei der Bestellung gespeichert werden.</p><p>${saved.reason}</p><p>Es wird <b>keine weitere Rechnung automatisch erzeugt</b>${saved.blocked ? '' : ' (bitte prüfen: die Sperre konnte nicht dauerhaft gesetzt werden)'}. Bitte die Rechnungs-ID von Hand bei der Bestellung eintragen; auch die Rechnungsmail an den Kunden geht erst danach raus.</p>`);
          await supabase.from('gift_orders').update({ alert_sent_at: new Date().toISOString() }).eq('id', body.orderId);
        } catch (alertErr) {
          logStep('Gift invoice alert failed', { error: alertErr instanceof Error ? alertErr.message : String(alertErr) });
        }
        return new Response(
          JSON.stringify({ success: false, code: 'save_failed', documentId, documentType, error: 'Die Rechnung wurde in LexOffice erstellt, konnte aber nicht bei der Bestellung gespeichert werden. Es wird keine zweite Rechnung erzeugt; bitte von Hand klären.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      logStep('Order updated with Lexoffice IDs', { table: 'gift_orders' });
    }

    // Note: LexOffice Public API has no mark-as-paid endpoint.
    // Payment status is tracked locally in our database instead.

    // Step 5: Update order with Lexoffice IDs and document type
    if (body.orderId && !isGiftOrder) {
      const updateData: Record<string, unknown> = {
            lexoffice_invoice_id: documentId,
            lexoffice_contact_id: contactId,
            lexoffice_document_type: documentType
          };
      
      // If this is an invoice (paid), also update payment status
      if (isInvoice && body.isPaid) {
        updateData.payment_status = 'paid';
      }

      // Update the correct table based on order type
      const tableName = isEventBooking ? 'event_bookings' : 'catering_orders';
      const { error: updateError } = await supabase
        .from(tableName)
        .update(updateData)
        .eq('id', body.orderId);

      if (updateError) {
        logStep('Failed to update order with Lexoffice IDs', { error: updateError, table: tableName });
      } else {
        logStep('Order updated with Lexoffice IDs', { table: tableName });
      }
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        documentId,
        documentType,
        contactId,
        orderNumber, // Return the (potentially new) order number
        message: `Lexoffice ${documentType} created`
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logStep('Error in create-lexoffice-invoice', { error: errorMessage });
    if (releaseOwnGiftClaim) { try { await releaseOwnGiftClaim(); } catch { /* Sperre verwaist nach 10 Min */ } }
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: errorMessage,
        message: 'Failed to create Lexoffice document'
      }),
      { 
        status: 200, // Return 200 so order isn't marked as failed
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});

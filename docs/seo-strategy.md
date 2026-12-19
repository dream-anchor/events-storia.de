# SEO Strategy - STORIA Events & Catering

## Overview

This document outlines the SEO and GEO (Generative Engine Optimization) strategy for events-storia.de.

---

## Current Implementation

### Technical SEO
- SSG (Static Site Generation) for all public pages
- JSON-LD structured data (FAQPage, LocalBusiness, etc.)
- Sitemap at `/sitemap.xml`
- Canonical URLs
- Mobile-responsive design
- Core Web Vitals optimized

### On-Page SEO
- Meta titles and descriptions per page
- H1/H2 heading hierarchy
- Alt text for images
- Internal linking structure

### Local SEO
- LocalBusiness schema
- NAP consistency (Name, Address, Phone)
- Service area: Munich and surrounding areas

---

## Pages & Keywords

| Page | Primary Keywords | Status |
|------|------------------|--------|
| Homepage | **Catering München** (besitzt den Begriff, Entscheidung 19.12.2026), Event Catering | Implemented |
| `/italienisches-catering-muenchen/` | **italienisches Catering München** (besitzt den Begriff, Entscheidung 19.12.2026) | Implemented |
| Events | Firmenfeier Catering, Geburtstag Catering | Implemented |
| Catering Menu | Fingerfood München, Buffet Catering | Implemented |
| FAQ | FAQ Catering München | Implemented |
| Kontakt | Catering Anfrage München | Implemented |
| Gutschein (`/gutschein/`, `/en/voucher/`) | Marke + Kauf: „STORIA Gutschein“, „STORIA Gutschein kaufen“ | Implemented (prerendert, Dez. 2026) |

### Gutschein: Keyword-Abgrenzung zu ristorantestoria.de
- Generische Gutschein-Keywords („Restaurant Gutschein München“, „Gutschein Restaurant München“, „Essensgutschein München“)
  gehören der Landingpage `https://www.ristorantestoria.de/gutschein-muenchen/` (EN: `/en/gift-voucher-munich/`).
- Die Shop-Seite `/gutschein/` ist die Kaufseite der Marke: Title „STORIA Gutschein online kaufen“, H1 „STORIA Gutschein verschenken“,
  kein „Restaurant-Gutschein München“ in Title/H1/Description. Textblock unter der FAQ bleibt kurz, verweist per Link auf die Landingpage.
- Gutscheine gibt es nur online (nicht im Restaurant, nicht telefonisch).
- Verweise von Catering-Seiten, Geschenkkörben und Startseite auf `/gutschein/` ändern Title/H1/Description dieser Seiten nicht.


### Zuordnung „Catering München“ (Entscheidung Antoine 19.12.2026)
- Die Startseite besitzt „Catering München“, `/italienisches-catering-muenchen/` besitzt „italienisches Catering München“. Titles beider Seiten und der Title „Ab 8 € pro Person“ auf `/catering-preise-muenchen/` bleiben unverändert (Letzterer wartet auf den Betreiber).
- `ristorantestoria.de/catering/` konkurriert nicht mehr um diese Begriffe: Title, H1 und Description stehen dort für Buffets bei Feiern (45/85/110 € pro Person). Die Seite verweist mit beschreibenden Links auf die Shop-Landingpages, die Anlass-Seiten des Restaurants (Hochzeit, Firmenfeier, Weihnachtsfeier, Geburtstag, Pizza, Lunch, Messe) tun es mit je einem Satz.
- Interne Verlinkung: Footer führt jetzt auch `/catering-preise-muenchen/`, `/fingerfood-catering-muenchen/` und `/catering-lieferservice-muenchen/`. `/catering/geschenkkoerbe/` bleibt bewusst aus der Sitemap (nicht vorgerendert, `noIndex`, Geschenkkorb-Keywords gehören ristorantestoria.de/geschenkkoerbe-muenchen/).
- KI-Badge: Der Text „KI-bearbeitet“ steht per CSS im Badge, nicht im DOM, damit er nicht im Linktext von Bildkarten landet. Die Kennzeichnung bleibt sichtbar, der Alt-Text nennt sie weiter.

---

## Structured Data

### Implemented
- [x] FAQPage (36 questions)
- [x] LocalBusiness
- [x] BreadcrumbList
- [x] Organization

### Planned
- [ ] Menu schema for catering items
- [ ] Event schema for bookings
- [ ] Review/Rating schema

---

## GEO Strategy (Generative Engine Optimization)

### Principles
1. Clear, factual answers to common questions
2. Entity-rich content (locations, services, prices)
3. Authoritative voice with specific details
4. FAQ content optimized for AI comprehension

### Implementation
- FAQ page with comprehensive Q&A
- Service descriptions with specific details
- Location mentions throughout content
- Price transparency

---

## Monitoring

### Tools
- Google Search Console
- Google Analytics 4
- Core Web Vitals monitoring

### KPIs
- Organic traffic
- Keyword rankings
- Click-through rate (CTR)
- Core Web Vitals scores

---

## Roadmap

### Q1 2026
- [x] FAQ page with JSON-LD
- [x] SSG prerendering
- [ ] Review schema implementation

### Q2 2026
- [ ] Blog/Ratgeber section
- [ ] Event landing pages
- [ ] Customer testimonials

---

*Last updated: February 2026*

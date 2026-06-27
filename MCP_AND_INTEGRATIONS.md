# DMC Software — Useful MCPs, Integrations & Plugins (research)

*Researched 24 June 2026 via the MCP registry + web. Two kinds of tools here: **(B) builder/ops** = help us build & run the app; **(A) in-app integrations** = APIs the production app calls. Phased MVP vs Future per the project scope.*

---

## TL;DR — recommended core stack

- **Database + Auth + Storage:** **Supabase** (managed Postgres, built-in auth, row-level security, file storage) — has an official MCP. Single best fit for a secure, low-ops app maintained by a non-programmer. Alt: Neon / PlanetScale (DB only).
- **Hosting/Deploy:** **Vercel** or **Cloudflare** (both fast globally, low-ops). Cloudflare has an MCP.
- **FX rates (no MCP needed):** official **CBAR** (Azerbaijan), **NBG** (Georgia), **CBA** (Armenia) daily feeds → store USD snapshot. Fallback aggregator: **Frankfurter** (free) or **Fluentax** (official multi–central-bank, incl. AZN/GEL/AMD).
- **Error monitoring:** **Sentry** (errors) + optionally **Datadog** (logs/metrics, has MCP).
- **Email (sending invoices/itineraries):** **Brevo** (MCP) or **SendGrid** (via Twilio kit).
- **Code/CI:** GitHub.

These cover the MVP. Everything else below is Future / optional.

---

## By category

### 1. Database / backend — **MVP**
| Tool | MCP? | Use | Notes |
|---|---|---|---|
| **Supabase** ✅ recommended | Yes (official) | Postgres DB + Auth + Storage + RLS | One platform = less to maintain; great for our role/office permissions via row-level security |
| Neon / PlanetScale | PlanetScale: yes | Managed Postgres/MySQL | DB only; pair with separate auth |
| MotherDuck | Yes | Analytics/reporting over data | Optional, for heavy Reports later |
| Cloudflare Developer Platform | Yes | Edge compute, KV, storage | If we host on Cloudflare |

### 2. Authentication & users — **MVP**
| Tool | MCP? | Use |
|---|---|---|
| **Supabase Auth** ✅ | via Supabase | Email/password, roles, sessions — simplest if DB is Supabase |
| Stytch | Yes | Auth provider (MFA, SSO) if we want auth separate from DB |
| Clerk / Auth0 | — | Popular alternatives (no registry MCP seen) |

### 3. Payments — **Future** (MVP finance is operational, not online payments)
| Tool | MCP? | Use |
|---|---|---|
| **Stripe** | Yes | Card payments, payment links, invoicing API |
| **PayPal** | Yes | Alt card/PayPal payments + invoices |
| Qonto | Yes | EU business banking + client/supplier invoices |
| Razorpay / Grasshopper | Yes | Regional alternatives |

### 4. Accounting / bookkeeping — **Future** (no VAT/tax accounting in MVP)
| Tool | MCP? | Use |
|---|---|---|
| **Zoho Books** | Yes | SME accounting, multi-currency invoicing — best-fit if you later want real books |
| Rillet | Yes | Plain-English GL queries |
| NetSuite | Yes | Enterprise ERP — overkill for now |

### 5. Currency / FX rates — **MVP** (direct API, NOT an MCP)
| Source | Use |
|---|---|
| **CBAR** (cbar.az) | Official AZN rates daily XML: `https://cbar.az/currencies/DD.MM.YYYY.xml` (USD, EUR, GEL…). Publishes ~16:00 Asia/Baku, Mon–Fri |
| **NBG** (nbg.gov.ge) | Official Georgian lari (GEL) rates API |
| **CBA** (cba.am) | Official Armenian dram (AMD) rates |
| **Frankfurter** (api.frankfurter.dev) | Free, no key, ECB-based — good fallback for EUR/USD majors |
| **Fluentax** | Paid, official rates from 114 central banks incl. CBAR/NBG/CBA — one unified, tax-grade feed if we want a single source |
**Plan:** pull official per-country rates daily, store the USD snapshot on each cost/payment (as the brief requires); manual override allowed.

### 6. Documents / PDF — **MVP** (already covered by skills, no MCP needed)
- Use the built-in **docx / pdf / pptx** skills + the **MICE&Travel deck designer** skill for branded Sales/Final Itinerary, Invoice, Voucher, Rooming list, Guide sheet. E-signature (DocuSign etc.) = Future, optional.

### 7. Email / messaging — **MVP for sending docs; WhatsApp = Future**
| Tool | MCP? | Use |
|---|---|---|
| **Brevo** | Yes | Transactional email (send invoices/itineraries), simple |
| **SendGrid** (Twilio kit) | plugin | Transactional email at scale |
| **Twilio** | plugin | SMS / **WhatsApp** reminders to partners/guides (Future) |

### 8. Maps & routing — **Future (V2 "Auto-Arrange Day")**
| Tool | MCP? | Use |
|---|---|---|
| **TomTom Maps** | Yes | Geocoding, routing, traffic — itinerary optimization & travel-time |
| Google Maps Platform | — | Alternative; richer POI data |
| Felt | Yes | Geospatial visualization |

### 9. Error monitoring & logging — **MVP (light) / Future (full)**
| Tool | MCP? | Use |
|---|---|---|
| **Sentry** | — | Error tracking (essential, cheap) — catch bugs in production |
| **Datadog** | Yes | Logs, metrics, uptime — when scale grows |

### 10. Hosting / deployment — **MVP**
| Tool | MCP? | Use |
|---|---|---|
| **Vercel** | — | Fast global hosting for the web app (great DX) |
| **Cloudflare** | Yes | Edge hosting + storage; fast everywhere |
| Lovable | Yes | AI app builder/deploy (optional prototyping path) |

### 11. Travel-supplier APIs — **Future** (rate import, flight status)
| Tool | MCP? | Use |
|---|---|---|
| **Turkish Airlines** | Yes | Flight status/schedule — relevant (your tours use TK) for Final Itinerary |
| Booking.com / Expedia / DirectBooker / Tripadvisor | Yes | Hotel search/rates reference (you negotiate net rates, so secondary) |
| Wyndham Hotels | Yes | You use Wyndham properties — direct hotel lookup |

---

## Deliberately NOT recommended
- **Full CRM connectors** (Close, Attio, Day AI, HubSpot): the brief says this is NOT a CRM — our lightweight partner module is built-in. Skip.
- **Enterprise ERP** (NetSuite): overkill for MVP.
- **OTA booking MCPs as a core dependency**: you're a DMC negotiating net rates, not reselling OTA inventory — keep these as optional reference only.

## Plugins (marketplace)
Few travel-specific plugins exist. Relevant general ones: **twilio-developer-kit** (SendGrid email + Twilio SMS/WhatsApp), **small-business** (invoice-chase). Document generation is better handled by the built-in skills.

---

## What this means for our build
- **MVP needs only:** Supabase (DB/auth/storage) + Vercel/Cloudflare (host) + official FX feeds + Sentry + Brevo/SendGrid + GitHub. All low-ops, secure, fast, non-programmer-friendly.
- **Architecture stays "integration-ready"** so Stripe/PayPal, Zoho Books, TomTom maps, WhatsApp and supplier APIs can be added later without rework — exactly the future-proofing the brief asks for.

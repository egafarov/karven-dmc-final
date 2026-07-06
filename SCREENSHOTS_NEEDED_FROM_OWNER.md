# Screenshots needed from you — heavy-JS prototypes (Phase 4)

These 5 prototype pages freeze the automated browser, so please capture them manually.

**How:** open each URL in your browser → take a full-page screenshot (or the sections listed) → save the PNG into
`C:\DMC SOFT\DMC SOFTWARE\prototype_audit\screenshots\prototypes\` using the **exact filename** given.
Tell me when done and I'll compare each against its real app page.

> Tip for a full-page shot in Chrome: F12 → Ctrl+Shift+P → type "screenshot" → "Capture full size screenshot". Or just capture the visible screen — that's enough.

| # | Open this URL | Save as (filename) | Please make sure these sections are visible |
|---|---|---|---|
| 1 | http://localhost:8899/DMC_Itinerary_Constructor.html | `DMC_Itinerary_Constructor.png` | Header (partner/dates), the **activity library** panel, and the **day-by-day hour timeline** with the draggable blocks. |
| 2 | http://localhost:8899/DMC_Guide_Chart.html | `DMC_Guide_Chart.png` | The **guide × day grid**, unassigned-groups area, and any conflict/free-day markers. |
| 3 | http://localhost:8899/DMC_Pricing_Engine_v4.html | `DMC_Pricing_Engine_v4.png` | The **hotel rows**, **services** table, **pax tiers**, and the **price/margin results** table (scroll so pricing is visible). |
| 4 | http://localhost:8899/DMC_Quotation_Screen.html | `DMC_Quotation_Screen.png` | The builder: **day-by-day programme** (left), **hotel options** (1–3), and the **Live price** table. |
| 4b | (same page) click **"Generate Sales Itinerary →"** | `DMC_Quotation_Screen_SalesItin.png` | The generated **Sales Itinerary** document view (so I can compare it to the app's `/quotations/[id]/sales-itinerary`). |
| 5 | http://localhost:8899/DMC_Reservation_Card.html | `DMC_Reservation_Card.png` | The **tab bar** (Services & confirmations · Passengers & rooming · Optionals · Finance/P&L · Documents · Notes & audit) and the top summary. If easy, also one shot of the **Finance/P&L** tab and one of **Documents**. |

That's it — 5 pages (Quotation Screen has 2 shots). Everything else (all app pages + the lighter prototypes) I capture myself.

---

## Recorded owner decision (Phase 4)
- **Reservations cockpit differences → GAPS, do not fix now** (audit mode). Recorded:
  - Missing **"Confirmations (per segment)"** column → gap (previously noted as deferred/future — now logged as an open gap per owner).
  - Missing **"Mkt" (source-market)** column → gap.
  - Missing **order-type ("Type") filter** → gap.
  These go into the final gap list; no code changes made.

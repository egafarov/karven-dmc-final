# Karven — Owner Test Start (staging)

This gets you into a **safe staging environment** to run your personal smoke test. Staging uses a
**separate database** (`karven-staging`) with throwaway data — nothing here touches production.

> There is **no hosted staging website yet** (the app isn't deployed anywhere). The correct way to
> test now is to **run the app on your own computer, pointed at the staging database.** It takes ~3
> minutes to start.

---

## 1. Start the app locally (pointed at staging)

1. Open a terminal in the app folder:
   ```
   cd "C:\DMC SOFT\DMC SOFTWARE\karven-app"
   ```
2. Create a file named **`.env.local`** in that folder with exactly these two lines (staging values):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://gkdevhytpemrziqxzyeq.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrZGV2aHl0cGVtcnppcXh6eWVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI3ODYzMjQsImV4cCI6MjA5ODM2MjMyNH0.txcQltQ8HoG-cEgOqdFjR_9rbLFAaga-LhgD0P4NhRo
   ```
   _(The anon key is safe to keep on your machine. The Users-admin screen also needs a service-role
   key, but you do NOT need it for this test — skip it.)_
3. Install and run:
   ```
   npm install
   npm run dev
   ```
4. Open **http://localhost:3000** in your browser. This is your "staging URL" for the test.

If `npm run dev` ever shows an env error, double-check the two lines in `.env.local` have no extra
spaces and are on one line each.

---

## 2. Log in

Open http://localhost:3000 — you'll get the login screen. Sign in as the admin:

- **Email:** `admin@a.test`
- **Password:** _sent to you in the chat message_ (staging-only; you can change it anytime in the
  Supabase dashboard → Authentication → Users).

---

## 3. Test users by role (all use the same staging password sent in chat)

These let you check who-sees-what later in the checklist. All are in tenant **A** except the last.

| Email | Role | Office | Use it to check |
|-------|------|--------|-----------------|
| `admin@a.test` | Admin | AZ | sees **all** offices + all P&L |
| `master@a.test` | Master | GE | sees GE **+ AM** (sub-office) + P&L |
| `finance@a.test` | Finance | GE | sees GE + AM + P&L |
| `superv@a.test` | Supervisor | GE | sees **GE only**, **no profit/margin** |
| `regular@a.test` | Regular | GE | sees **GE only**, **no profit/margin** |
| `subreg@a.test` | Regular | AM | sees **AM only** |
| `azreg@a.test` | Regular | AZ | sees **AZ only** |
| `regular@b.test` | Regular | **Tenant B** | proves tenant isolation — sees **nothing** from tenant A |

> Note on costs vs profit: Regular/Supervisor **can** see supplier **cost amounts** for their own
> office (they need them to operate), but **cannot** see **profit/margin** (P&L). Confirm this when you
> reach the visibility steps.

---

## 4. What real data to enter first (keep it small)

Before the flow, enter just enough real data:

1. **Settings → brand:** your real brand name, contact, bank details, logo (so documents look right).
2. **Hotels & rates:** add **one** real hotel + **one** group rate (single / double-twin / extra-bed,
   with a validity range that covers your test dates). _(Or reuse the demo hotels already present.)_
3. **Partner:** one real B2B partner.

That's enough to run the narrow test end-to-end.

---

## 5. Your first narrow test — exact order

Do these in sequence. Expected result is in _italics_.

1. **Partner** — create your real partner (code, name, country, currency, commission, terms).
   _Saved; appears in the partner picker._
2. **Quotation** — `/quote` (or the New Quotation button). Pick the partner, set dates + one pax tier,
   add the hotel + a couple of services. Save.
   _Per-person and total prices look correct for the pax tier._
3. **Sales Itinerary** — open the quotation's Sales Itinerary document; **Print → Save as PDF**.
   _Shows hotels "or similar", includes/excludes, price table, validity, child policy._
4. **Convert to Reservation** — convert the quotation.
   _Quotation becomes **Won**; a reservation is created in **Option / Waiting**._
5. **Invoice** — on the reservation, generate the invoice; while it's a **draft**, edit a line if you
   want, then **Mark sent**.
   _Number is **INV-00001** style; after sending, lines are **locked**._
6. **Payment** — record a **partial client payment** on the invoice.
   _Balance updates; status moves toward paid._
7. **P&L** — open the reservation's **Reservation P&L (USD)** panel.
   _Revenue − supplier cost + commissions shows a sensible profit/margin._

When this 7-step flow works cleanly, continue with the full **ALPHA_SMOKE_TEST_CHECKLIST.md** (which
also covers cancel + reissue, archived adjustments, the audit log, and role visibility).

---

## If something looks wrong
Note the **step number** and **what you saw vs expected**, and send it back. Don't hand-fix data
around it — finding these is the whole point of the alpha. Fixes are on me.

_Staging DB: `gkdevhytpemrziqxzyeq` · production is untouched and not deployed._

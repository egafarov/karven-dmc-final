# PROTOTYPE_INVENTORY_VERIFIED — Phase 1

**Audit:** Prototype-to-Production Verification (READ-ONLY)
**Generated:** 1 July 2026
**Branch:** `prototype-porting-verification-audit`
**Evidence basis:** direct inspection of each `DMC_*.html` file via Desktop Commander — `<title>`, subtitle/`.crumb`, `<h1>`, `<button>` labels, `<th>` columns extracted from source (`prototype_audit/proto_titles.txt`, `prototype_audit/proto_structure.txt`). SHA256 per file in `prototype_audit/prototype_hashes.txt`.
**Screenshots:** a read-only static server is running (`http://localhost:8899/`) serving these files for capture. Prototype screenshots are captured to `prototype_audit/screenshots/prototypes/`. Any not yet captured are marked *pending* and will be filled during the visual pass (Phase 4).

> Scope note: the **33 canonical prototypes live in the workspace root**. Identical historical copies also exist under `_archive_superseded/` and `_BACKUP_2026-06-27_alpha-baseline/`; those are **not** separate modules and are excluded from this inventory (they are duplicates kept as backups).

---

## Summary counts
- **33** canonical prototype files found (`C:\DMC SOFT\DMC SOFTWARE\DMC_*.html`).
- 0 failed to open (all readable; static server returns HTTP 200 — verified on `DMC_App.html`).
- Categories: **2** shell/auth (App, Login), **8** supplier/catalogue modules, **5** planning/quotation, **9** operations & documents, **6** finance/reports/CRM/admin, **3** cross-cutting (Blackout, Activity Log, Work Queue).

---

## Inventory (P01–P33, alphabetical by filename)

Legend: **ID** · file · SHA256 (short) · title · purpose · key sections/actions · tables/columns · filters/KPIs · doc outputs · dependencies.

### P01 — DMC_Activity_Log.html
- Hash `B43E410E3DB9…597A` · Title "DMC — Activity Log" · H1 "Activity Log"
- Purpose: *System-wide audit trail — who changed what, when; also feeds contextual history tabs on each record.*
- Table columns: **When, User, Module, Action, Entity, Details (before→after)**.
- Filters/KPIs: (module/user/date filters implied). Doc outputs: none.
- Dependencies: `audit_log` data across all modules.

### P02 — DMC_App.html
- Hash `098E2E46…A6C5` · Title "Karven — DMC Operations" · H1 "Home" · sub "Your DMC workspace"
- Purpose: application shell / dashboard home. Actions: **Sign out**, "Open in new tab".
- Dependencies: navigation to every module.

### P03 — DMC_Blackout_Calendar.html
- Hash `A67A80BF…9EA2` · H1 "Blackout Calendar"
- Purpose: *Closed/congested dates by country & city — auto-warns at quotation and inserts a remark into the Sales Itinerary.*
- Buttons: **Check, + Add blackout, Close, Save blackout, Cancel, edit, delete**.
- Table columns: **Severity, Scope, Period, Reason, Sales-Itinerary remark**.
- Interactive: date-range **Check** tool. Dependencies: quotation, Sales Itinerary.

### P04 — DMC_Cost_Sheet.html
- Hash `CEB63EB6…2965` · H1 "Cost Sheet & Reconciliation"
- Purpose: *Expected (from sold calc) vs Actual — savings, overruns, balances & cash settlement.*
- Buttons: **Mark reconciled**. Table columns: **Service, Expected, Actual (inv.), Paid, Balance, Δ vs calc, Reason**.
- Dependencies: reservation cost lines, supplier payments.

### P05 — DMC_Extra_Services.html
- Hash `3D27E53A…7EA3` · H1 "Suppliers · Extra & Custom Services"
- Purpose: *one-off / non-standard / MICE-like services — fed into quotation & invoice as extra-service lines.*
- Buttons: **+ Extra service**. Columns: **Service, Supplier, Office, City, Type, Unit, Cost, Cur, Min, Lead, Comm., Status**.
- Dependencies: quotation, invoice.

### P06 — DMC_Final_Itinerary.html
- Hash `C89B400C…256B` · H1 "Final Itinerary"
- Purpose: *Confirmed operational document generated from the reservation; real route.*
- Buttons: **PDF, Word**. Columns: **Day/City, Meals, Programme, Day, Date, Rooms, Hotel, Status, Meal, Restaurant, Menu**.
- Doc outputs: PDF, Word. Dependencies: reservation, itinerary days, restaurants/menus.

### P07 — DMC_Finance.html
- Hash `B77681B4…DF52` · H1 "Finance"
- Purpose: *Reservation finance on co-work model — partner billing, inter-office settlement, supplier payments & P/L. Consolidation in USD.*
- Buttons: **+ Record payment, + Add penalty/cancellation, + Add free-room line**.
- Columns (multi-panel): payments (**Date, Type, Amount, Method, Status**), settlement (**From→To, Segment price, Settled, Outstanding, Scope**), penalties (**Event, Off, Supplier side, Partner side, Operational P/L**), free-rooms (**Hotel, Free received, Granted to partner, Retained, Room value, Margin**).
- Dependencies: reservations, segments, payments, penalties, commissions.

### P08 — DMC_Guide_Chart.html
- Hash `1B3FFF71…C310` · H1 "Guide Chart"
- Purpose: *Visual guide planner — drag an unassigned group onto a guide; conflicts & free days at a glance.*
- Interactive: **drag-assign**, conflict/free-day detection. (Buttons are day-cell controls.)
- Dependencies: guides catalogue, reservations (dates/guides).

### P09 — DMC_Guide_Operation_Sheet.html
- Hash `C181303F…01CB` · H1 "Guide Operation Sheet"
- Purpose: *Operational sheet for the guide — includes private guide-only instructions; one sheet per guide / country segment.*
- Buttons: **PDF, Word**. Columns: **Day/Date, Time, Programme, Meals (restaurant · menu), Hotel, Transport**.
- Doc outputs: PDF, Word. Dependencies: reservation, days, restaurants.

### P10 — DMC_Guides_Module.html
- Hash `82506ABD…A34A` · H1 "Suppliers · Guides"
- Purpose: guides catalogue — *guides, rates by service type, expenses.*
- Buttons: **+ New Guide, Edit, Profile, Rates, Expenses policy, + rate**.
- Columns: **Guide, Languages, Guide-driver, Hometown, Rating, Full-day, License, Status**; rate sub-table **Service type, Amount, Cur, Validity, Notes**.

### P11 — DMC_Hotels_Module.html
- Hash `7A91B1AD…2487` · H1 "Suppliers · Hotels"
- Purpose: hotel rate catalogue feeding the pricing engine.
- Buttons: **+ New Hotel, Edit, Main data, Contacts, Rooms & occupancy, Rates, Policies & stop-sale, + contact, + rate**.
- Columns: list (**Code, Hotel, City, ★, Rooms, Contract, Rates, Market, Status**); contacts (**First/Last name, Position, Mobile, Email, DOB, Remind, Note**); rates (**Valid from, Valid to, Season, Room, Occup., Meal, Grp/Ind, Type, Single, Dbl Suppl, Extra Bed, Cur**).

### P12 — DMC_Invoice.html
- Hash `B490DC61…5B7E` · H1 "Invoice"
- Purpose: *Generated from the reservation — editable lines before sending; Finance/Master/Admin (office-scoped).*
- Buttons: **PDF, Word, Excel, Save, + Add line**. Columns: **#, Description, Qty, Unit price, Amount**.
- Doc outputs: PDF, Word, Excel.

### P13 — DMC_Itinerary_Constructor.html
- Hash `73BD8305…CB78` · H1 "Itinerary Constructor"
- Purpose: *Drag activities from the library onto the day timeline; duration sets block height; conflicts flagged live.*
- Buttons: **Use in quotation →**. Interactive: **drag-drop day/hour timeline**, live conflicts.
- Dependencies: landmarks/restaurants catalogues; feeds quotation.

### P14 — DMC_Landmarks_Module.html
- Hash `579C17D9…5C9D` · H1 "Suppliers · Landmarks"
- Purpose: *Museums & sights — fees, working days, durations, combo tickets.*
- Buttons: **+ New Landmark, Landmarks, Combined tickets, + combo**.
- Columns: **Landmark, City/area, Type, Fee, Duration, Working days, Guide, Combo**; combo (**Members, Individual, Saving, Status**).

### P15 — DMC_Login.html
- Hash `4ED22A12…5836` · Title "…Sign in"
- Purpose: authentication page.

### P16 — DMC_Offices.html
- Hash `703ECB87…C3F7` · H1 "Offices"
- Purpose: *Each office is a profit center with its own currency & suppliers — basis for joint-office (co-work) ops & settlement.*
- Buttons: **+ New office, Delete, Save**. Columns: **Code, Office, Type, Currency, Countries/segments, Operated by, Status**.

### P17 — DMC_Optionals_Catalog.html
- Hash `28088748…DBD0` · H1 "Optionals Catalog"
- Purpose: *Reusable optional excursions & meals — sold in addition to base program; on-site (guide collects) or by operator.*
- Buttons: **+ New optional, Delete, + Add cost line**. Columns: **Optional, City, Type, Price pp, Min pax, Cost pp*, Margin pp*, Commissions**; cost lines (**Item, Supplier, Basis, Amount, Ccy, = USD**).

### P18 — DMC_Partners_CRM.html
- Hash `2C2DA007…A745` · H1 "Partners — CRM"
- Purpose: *B2B partners & contacts — quotation history, follow-ups, brands, payment terms. Small embedded CRM, not a sales pipeline. Admin & Master only.*
- Buttons: **+ New partner, Delete, Save, + Contact, + Follow-up, + Add, + rule, Move to another firm, remove**.
- Columns: partners (**Code, Partner, Country, Brand, Type, Payment terms, Contract, Quotes, Conv., Owner**); history (**Date, Tour, Ver, Value, Status, Follow-up**); commission matrix (**Destination, Segment, %**).

### P19 — DMC_Pricing_Engine_v4.html
- Hash `02461925…D2C9` · H1 "Group Pricing v4"
- Purpose: the raw group pricing engine v4 (pax tiers, FOC/TL, markup, occupancy).
- Buttons: **+ line, + leader, + tier, + child**. Columns: **Hotel, Cur, Nts, Single, DblSup, ExtBed** / **Service, Cat, Supplier, Scope, U, Price, TL?** / **Pax, Vehicle, Label, %, $/pp, Mode, Cost pp, Share** / **Pax tier, Occupancy, Sells at, Margin**.

### P20 — DMC_Program_Templates.html
- Hash `A9015ECE…EE9C` · H1 "Program Templates"
- Purpose: *Reusable program structures with saved pricing snapshot; Recalculate makes a new version on current rates.*
- Buttons: **+ New template, Use in quotation, Recalculate, Run recalculation, Save as new version**.
- Columns: **Hotel option, Single suppl., Option, Single**.

### P21 — DMC_Quotation_Pipeline.html
- Hash `D2B3316D…AA05` · H1 "Quotation Pipeline"
- Purpose: *Track every offer Draft→Sent→Follow-up→Revised→Won/Lost/Expired; Won converts to a reservation.*
- Buttons: **+ New quotation, convert →**. Columns: **Quotation, Partner, Tour, Value, Sent, Status, Follow-up, Result**.
- KPIs: status counts + win-rate + overdue follow-ups (per source script). Filters: Status, Partner, Search. Role/office view selector.

### P22 — DMC_Quotation_Screen.html
- Hash `17FE18AE…7CEB` · H1 "Quotation"
- Purpose: *Build a program from the catalog; engine prices it live; 1–3 hotel options.*
- Buttons: **Save, Generate Sales Itinerary →, + option, Add, + day, remove, Back to builder, Export PDF**.
- Sections/columns: header (partner, tour code, dates, pax, FOC, kids, order type), **Day-by-day programme** (add-from-catalog), **Hotel options** (1–3, "or similar"), **Live price** table, Status & follow-up. Pricing table cols: **PAX, DESTINATION, DAY, MEALS, PROGRAMME** (+ price rows).
- Doc outputs: Sales Itinerary (PDF).

### P23 — DMC_Reports.html
- Hash `264A5715…22C9` · H1 "Reports"
- Purpose: *Management & operational reports — office-scoped, consolidated in USD; export CSV/Excel.*
- Buttons: **Export CSV**. Columns: dynamic per report. (Source lists a report catalogue — to be enumerated in Phase 5.)

### P24 — DMC_Reservation_Card.html
- Hash `8483B9F3…2116` · H1 "Reservation · WGN030726-3C"
- Purpose: *the operational heart* of a booking.
- Tabs/buttons: **Change status, Services & confirmations, Passengers & rooming, Optionals, Finance / P&L, Documents, Notes & audit, Release whole group, Import Excel, + pax, + client payment, + supplier payment, + note, edit cost/price, Open, PDF**.
- Columns: services (**Service, Days, Office, Supplier, Cost, Status**); holds (**Hotel, City, Held rooms, Release deadline, Days left, After deadline**); pax (**#, Title, First/Last name, Passport, Nationality**); optionals (**Optional, Channel, Min, Price pp, Took, Collected, Comm., Profit**); finance (**Type, Party, Amount, Date**).

### P25 — DMC_Reservations.html
- Hash `A05F23DC…CFAD` · H1 "Reservations · All Groups"
- Purpose: *Operational cockpit — every group, status, confirmations, payments & what needs attention.*
- Buttons: **+ New**. Columns: **Code, Mkt, Partner, Route, Travel · countdown, PAX, Confirmations (per segment), Status, Payment, Docs, Attention**.
- KPIs: departures<30d, awaiting confirmation, balance due (role-gated), need attention. Filters: Status, Country, Type, Attention, Search. Role/entity view selector.

### P26 — DMC_Restaurants_Module.html
- Hash `07321388…AE7B` · H1 "Suppliers · Restaurants"
- Purpose: *menus, commissions & typical meal types.*
- Buttons: **+ New Restaurant, Edit, Main data, Contacts, Menus, Commission, + contact, + menu, set default**.
- Columns: **Restaurant, City, Cuisine, Cap., Halal, Menus, From, Commission, Status**; contacts (**…, Mobile, Email, Note, Call-ahead**).

### P27 — DMC_Rooming_List.html
- Hash `3C6EBEF2…2DA0` · H1 "Rooming List"
- Purpose: *Room allocation; names can be filled later (NO NAME placeholders allowed).*
- Buttons: **PDF, Word, Excel**. Columns: **Room, Type, Guest name, Passport, Nat., Notes**.

### P28 — DMC_Settings.html
- Hash `7ACF8150…A6C1` · H1 "Settings"
- Purpose: *Company config — brands feed every document; defaults, FX, numbering & rules.*
- Buttons: **+ New brand, Save, + Account**. Columns: brand bank (**Ccy, Beneficiary, IBAN/account, Bank·SWIFT, Correspondent**); FX (**Currency, Rate→USD, Source, Updated**); defaults (**Pax tier, Default markup**); numbering (**Document, Pattern, Example, Rule**).

### P29 — DMC_Tour_Library.html
- Hash `D63D36AC…4996` · H1 "Tour Library"
- Purpose: *Every tour you've ever calculated — filter, reuse, recalculate, send to a new partner.*
- Buttons: **+ New tour, Countries filter, Clear, Reset, Open, Recalculate (current rates), Reuse for a new partner →, view**.
- Columns: **Tour, Countries, Nights, Halal, Meal, From pp, Sent, Prices, Status, Updated**; send history (**Date, Partner, Version, By, Result/follow-up**).
- Filters: Countries(+exact), Nights range, Halal, Prices(current/needs recalc), Partner, Status, Optionals, Market, Meal.

### P30 — DMC_Transport_Module.html
- Hash `C2229EBC…D213` · H1 "Suppliers · Transport"
- Purpose: *Vehicle types & transport companies — cost entered manually per quotation.*
- Buttons: **Vehicle types, Transport companies, Routes/distances, + vehicle type, + company, + route**.
- Columns: vehicles (**Vehicle type, Category, Max capacity, Suggested pax range, Notes, Status**); companies (**Company, City, Phone, Contacts, Note**); routes (**From, To, km (one-way), ~ Drive**).

### P31 — DMC_Users.html
- Hash `F88918B0…0636` · H1 "Users & Roles"
- Purpose: *User accounts, roles & office membership — drives every permission & visibility rule.*
- Buttons: **+ New user, Deactivate, Save, Generate**. Columns: users (**Name, Email, Login, Role, Offices, Status**); permission matrix (**Capability, Admin, Master, Finance, Supervisor, Regular**).

### P32 — DMC_Voucher.html
- Hash `1CC169F4…2612` · H1 "Voucher"
- Purpose: *One general tour voucher — confirms booked services.*
- Buttons: **PDF, Word**. Columns: **Dates, City, Hotel, Nights, Board**.

### P33 — DMC_Work_Queue.html
- Hash `9CC9AB8E…FEBB` · H1 "Work Queue — what needs attention"
- Purpose: *daily aggregation across reservations, finance & CRM — the "4-day-before" reminder surfaced.*
- Buttons: **Open, Snooze, Done**. Dependencies: reservations, finance, CRM.

---

## Notes carried into later phases
- **Doc outputs advertised by prototypes:** Final Itinerary, Guide Op Sheet, Invoice, Rooming, Voucher all show **PDF + Word** (Invoice & Rooming also **Excel**). Phase 4/5 must check these export buttons exist in the app.
- **Interactive behaviours to verify:** Itinerary Constructor (drag timeline), Guide Chart (drag-assign), Blackout (date-range Check), Reservation Card (tabbed incl. "Notes & audit", "Import Excel"), Tour Library (multi-filter), Quotation Pipeline (KPIs + win-rate).
- **Role/visibility assumptions stated in prototypes:** Partners CRM = Admin & Master only; Invoice = Finance/Master/Admin office-scoped; Users = permission matrix; Reservations/Finance = office/role view selectors.
- **Screenshots:** static server ready on `:8899`; prototype captures to be attached in Phase 4 visual pass (app-side captures require owner login — pending).

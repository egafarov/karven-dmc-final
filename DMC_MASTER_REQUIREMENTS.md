# DMC MASTER REQUIREMENTS

**Project:** Incoming DMC / Incoming Travel Agency Automation Program  
**Working title:** DMC Software  
**Version:** 1.0 draft for Claude project  
**Language of this specification:** English  
**Primary interface/document language for MVP:** English  

---

## 0. Important Definition

This product is **not a CRM system**.

It is an **Incoming DMC / Incoming Travel Agency Automation Program** for managing the full operational lifecycle of incoming tours, groups, individual services, quotations, reservations, suppliers, documents, payments, profit/loss and reporting.

A simple CRM module exists only as a small internal part of the system for managing:

- B2B partners / travel agencies
- B2C clients, if needed
- client contacts
- partner brands and templates
- payment terms
- quotation history
- follow-ups

The core of the system is DMC operations automation.

---

## 1. Source Files and Business References

The following uploaded files are treated as source material:

1. **DMC soft brief.docx**  
   Main business requirements and module logic.

2. **CALCULATOR_v7.xlsx**  
   Reference for pricing, pax tiers, FOC/TL logic, markup logic, selling price table and flexible cost calculation.  
   The software must not mechanically copy the Excel file. It must improve the Excel logic and turn it into a flexible pricing engine.

3. **MT_Sales_Itinerary_AZE_GEO_ARM_3.docx**  
   Reference for the commercial Sales Itinerary / Quotation document.

4. **MT_Final_Itinerary_WG3C.docx**  
   Reference for the confirmed operational Final Itinerary document.

5. **Invoice 32.pdf**  
   Reference for a simple commercial invoice structure.

6. **Hand-drawn itinerary constructor sketch**  
   Reference for the visual drag-and-drop itinerary constructor concept.

---

## 2. Product Goal

The system must help an incoming DMC/incoming travel agency manage the full workflow:

```text
Partner / Client
→ Quotation Request
→ Sales Itinerary / Calculation
→ Follow-up
→ Won / Lost / Expired
→ Confirmed Reservation
→ Final Itinerary
→ Operations
→ Supplier Confirmations
→ Invoice
→ Client Payments
→ Supplier Payments
→ Profit/Loss
→ Reports
→ Archive
```

The system must reduce manual Excel/Word work, prevent calculation mistakes, keep every quotation and reservation history, centralize supplier data, and show true operational profit/loss.

---

## 3. MVP Scope

The MVP must include:

- Dashboard / All Groups
- Quotation / Calculation records
- Reusable Program Templates / Sales Itinerary Templates
- Visual manual drag-and-drop itinerary constructor
- Reservation card
- Simple built-in CRM for partners and quotation history
- Hotels module
- Restaurants module
- Transport module
- Guides module
- Landmarks module
- Finance module, operational level only
- Reports module, simple but flexible
- Users and rights
- Sales Itinerary generation
- Final Itinerary generation
- Invoice generation
- General tour voucher generation
- Rooming list
- Guide operation sheet
- Audit/history log
- Multi-currency cost support with management reporting in USD

---

## 4. Explicit Non-Goals for MVP

The following are **not** part of MVP:

- Full tax accounting
- VAT / ƏDV / Georgian VAT accounting
- Full government-compliant accounting ledger
- Automatic email integration
- Supplier portal
- Automatic supplier booking requests
- Automatic supplier confirmations
- AI name-list reader / OCR
- Google Maps / logistics optimization
- Auto Arrange Day
- Advanced route optimization
- Separate MICE-specific module
- Lead scoring
- Generic startup CRM pipeline logic
- B2C online booking engine
- Customer self-service portal

However, the architecture must be prepared for future versions where some of these features may be added.

---

## 5. Core Business Concepts

### 5.1 Partner / Client

A partner/client is the party requesting quotations or confirming reservations.

Typical cases:

- B2B travel agency
- Tour operator
- Corporate client
- Individual/B2C client, less common

B2B partner data must include:

- Short partner code
- Full legal/commercial name
- Country
- City
- Address
- Website
- Logo
- Contacts
- Contract availability
- Contract expiry date
- Credit terms
- Payment term days, if any
- Brand/template used for offers
- Notes
- Quotation history
- Reservation history

### 5.2 Quotation / Calculation Record

A quotation is a calculation or proposal prepared for a partner/client.

Important rule:

> A quotation is **not** a reservation.

Every calculation must be saved under the related partner/client history, even if the client never confirms it.

The purpose is to know:

- what was calculated
- for whom
- when
- by whom
- for which route, pax, dates and hotels
- which price was offered
- whether follow-up is needed
- whether the partner often asks but does not confirm
- what was later won, lost, revised or expired

### 5.3 Reservation

A reservation is a confirmed or operational booking/order.

A quotation becomes a reservation only when the client confirms it.

If a quotation is converted into a reservation, the quotation status automatically becomes `Won`.

### 5.4 Program Template / Sales Itinerary Template

Most offers are custom-made. However, the same or similar proposal must be reusable for multiple partners.

A program template stores:

- itinerary structure
- days and routing
- service logic
- typical/placeholder services
- hotel options
- meal types
- included landmarks
- pax tier structure
- previous pricing snapshot
- remarks
- validity text
- document output structure

The system must allow a user to:

- create a quotation from scratch
- save it as a reusable program template
- clone/reuse a template for another partner
- edit it
- recalculate it with current rates
- preserve old versions

### 5.5 Service Line

Most operational and financial logic should be based on a common concept called `Service Line`.

Examples of service lines:

- hotel accommodation
- restaurant lunch
- restaurant dinner
- guide service
- transport service
- museum/landmark entrance
- water
- porterage
- visa service
- flight ticket
- train ticket
- extra service
- guide expenses
- driver expenses
- cancellation penalty
- commission revenue

Each service line should have at least:

- service type
- date or date range
- country
- city/area
- office owner
- supplier, if applicable
- description for internal use
- description for client document, if visible
- net cost
- sale price
- currency
- exchange rate snapshot
- quantity logic
- per-person or per-group logic
- confirmation status
- payment status
- visibility to client
- notes
- private notes
- audit history

---

## 6. Main Workflows

## 6.1 Quotation Workflow

```text
New request received
→ Select / create partner
→ Create quotation request
→ Build or clone Sales Itinerary
→ Set dates, route, pax tiers and hotel options
→ Calculate pricing
→ Generate Sales Itinerary / Quotation
→ Send to partner
→ Set follow-up date
→ Revise / expire / mark lost / convert to reservation
```

Quotation statuses:

- `Draft`
- `Sent`
- `Follow-up Needed`
- `Revised`
- `Won`
- `Lost`
- `Expired`

When a partner confirms the offer:

```text
Quotation → Convert to Reservation → Quotation status becomes Won
```

The old quotation and all versions remain stored.

## 6.2 Reservation Workflow

```text
Confirmed quotation or direct booking
→ Create Reservation Card
→ Assign office owner and joint offices
→ Confirm dates, route, pax, flights
→ Confirm passengers and rooming
→ Assign real suppliers
→ Confirm services
→ Create Final Itinerary
→ Generate invoice
→ Track client payments
→ Track supplier payments
→ Operate tour
→ Complete tour
→ Add final commissions/adjustments
→ Calculate final profit/loss
→ Archive after 14 days
```

Reservation statuses:

- `Option / Waiting Confirmation`
- `Confirmed`
- `In Operation`
- `Completed`
- `Cancelled`
- `Archived`

Completed reservations move to Archive automatically **14 days after the tour end date**.

Cancelled reservations must not be deleted.

---

## 7. Quotation Versions and Recalculation

Every quotation can have versions:

```text
Quotation v1 — initial calculation
Quotation v2 — revised dates
Quotation v3 — different hotel option
Quotation v4 — recalculated with current rates
```

Old versions must remain available.

### 7.1 Recalculate Button

Program Templates and Quotation Versions must have a **Recalculate** button.

When clicked, the system must:

1. Ask for new dates.
2. Use current active rates for hotels, restaurants, landmarks, guides and other service data.
3. Recalculate all pax tiers and options.
4. Show warnings for missing or expired rates.
5. Create a new quotation version.
6. Preserve the old version and pricing snapshot.

### 7.2 Editing Before Recalculation

If only the price needs updating:

```text
Open old program → Recalculate → enter new dates → create new quotation version
```

If the itinerary needs changing:

```text
Open old program → Edit itinerary/services → Recalculate → create new quotation version
```

### 7.3 Missing Rates

If a current rate is missing, the system must not silently calculate wrong prices.

It must warn:

- current hotel rate missing
- restaurant menu price expired
- landmark price missing
- guide rate missing
- transport cost manual input required
- currency exchange rate missing
- old rate is being used

The user may manually enter a price or confirm use of an old rate, but this must be logged.

---

## 8. Sales Itinerary vs Final Itinerary

### 8.1 Sales Itinerary / Quotation

This is a commercial proposal sent to the partner.

It may include:

- destination/countries
- duration
- route / in-out
- tour code or program code
- day-by-day programme
- meal plan
- package includes
- package does not include
- pricing table
- pax tiers
- seasons
- hotel options
- hotel names as “or similar”
- child policy
- important remarks
- quotation validity
- blackout dates
- company branding

It should not usually include:

- final confirmed restaurants
- exact menus
- supplier private details
- internal costs
- guide phone numbers
- driver data
- emergency operational contacts
- private notes

### 8.2 Final Itinerary

This is the confirmed operational document after reservations and suppliers are finalized.

It may include:

- arrival/departure flights
- exact arrival/departure time
- detailed day-by-day program
- confirmed hotels
- rooming summary
- guide information
- emergency contacts
- transport information
- coach company
- vehicle model
- driver details, if confirmed
- restaurant list
- menus by date and meal
- final operational notes

Final Itinerary is not just a prettier Sales Itinerary. It is the operational execution document.

---

## 9. Visual Manual Drag-and-Drop Itinerary Constructor

The system must include a visual itinerary constructor.

The user should build the itinerary by dragging service/activity blocks into a day timeline.

### 9.1 Layout Concept

At the top:

- tour dates
- in/out cities
- countries
- route summary

Main area:

- day-by-day timeline
- each day has a vertical time scale
- user can drop blocks into the day
- blocks show activity/service name and approximate duration

Right panel:

- searchable/filterable library of available elements

Filters in the right panel:

- country
- city/area
- type of activity/service
- paid/free
- duration
- active/passive
- cuisine type for meals
- hotel category for accommodation
- landmark type

### 9.2 Available Drag Blocks

The right library should include at least:

- Landmarks
- Meals
- Accommodation
- Transport
- Guide
- Extra Services
- Free Text / Note

Examples:

- Gobustan Tour
- Mud Volcanoes
- Ateshgah
- Yanardag
- Old City Tour
- Highland Park
- Local Lunch
- Asian Lunch
- Dinner
- 4-star accommodation
- Transfer
- Full-day guide

### 9.3 Duration Logic

Each block should have a default duration.

Examples:

- landmark duration comes from Landmark module
- lunch default may be 1 hour
- dinner default may be 1.5 hours
- Old City tour may have predefined duration
- transfer can be manual in MVP
- free text can have manual duration

Users must be able to change duration manually.

### 9.4 Sales vs Final Detail Level

In Sales Itinerary:

```text
Local Lunch
4-star hotel accommodation
Guided Old City excursion
```

In Final Itinerary:

```text
Lunch → Restaurant: Novbahar → Menu: Local Azerbaijani Menu → Cost: 25 AZN pp
Hotel → Wyndham Baku → STD TWN/DBL/SGL rates
Guide → Samaya → phone number
Transport → AFN LLC → Travego coach
```

The same itinerary block may start as a typical/placeholder service in Sales stage and become a real confirmed service in Final stage.

### 9.5 MVP Warnings

The MVP should warn about:

- time overlaps
- missing duration
- missing price
- missing supplier
- landmark closed on selected day
- service visible in itinerary but not included in cost
- cost exists but sale price is zero
- sale price lower than net cost
- too many activities in one day, as a soft warning only

### 9.6 Future: Auto Arrange Day

Auto Arrange Day is **not** part of MVP.

It belongs to V2 because it requires Google Maps or similar map/distance integration.

Future Auto Arrange Day may:

- calculate travel time between places
- propose logical visit order
- warn about impossible routing
- account for traffic
- account for border crossing time
- account for mountain roads or seasonal closures
- rearrange blocks within a day

MVP must not attempt automatic route optimization.

---

## 10. Pricing Engine

The pricing engine is one of the most important parts of the system.

It must be inspired by the uploaded Excel calculator, but must be more flexible, structured and scalable.

### 10.1 Core Pricing Principles

The system must calculate:

- net cost
- FOC/TL cost
- cost per paying pax
- markup
- sale price per person
- single supplement
- total sale amount
- profit
- margin
- commission income
- operational profit/loss

Management reporting currency is **USD**.

Supplier costs may be in:

- AZN
- GEL
- AMD
- USD
- EUR
- other currencies if needed later

Each cost must store its original currency and exchange rate snapshot.

### 10.2 Pax Ranges

Pax ranges must not be hard-coded.

The system should provide default presets such as:

- `40+1 FOC`
- `35+1 FOC`
- `30+1 FOC`
- `25+1 FOC`
- `20+1 FOC`
- `15+1 FOC`
- `10+1 FOC`
- `10+1 FOC (Sprinter)`

But the user must be able to edit them for each quotation.

Example:

Client asks for `23+1`.

The user can change:

```text
25+1 FOC → 23+1 FOC
From pax: 23
To pax: 23
```

and recalculate only for that client/quotation.

### 10.3 Multiple Options for Same Pax Range

The same pax range may have multiple pricing options.

Example:

```text
10+1 FOC (Coach)
10+1 FOC (Sprinter)
```

Both may be valid but have different transport cost and selling price.

### 10.4 Markup Methods

The system must support:

- percentage markup
- fixed per-person markup
- manual selling price override
- optional future fixed total markup

If both percentage markup and fixed per-person markup are entered for the same row, the system must warn:

```text
Choose either % markup or per-person markup, not both.
```

Default logic may prioritize percentage markup, but the user must be clearly warned.

### 10.5 Suggested Formula Logic

Conceptually:

```text
Net pp cost = direct pp costs + group costs divided by paying pax + FOC/TL cost distributed to paying pax

If % markup:
Selling pp = Round up(Net pp cost × (1 + markup %))

If fixed pp markup:
Selling pp = Round up(Net pp cost + fixed markup pp)

If manual override:
Selling pp = user-entered value
```

All manual overrides must be logged.

### 10.6 FOC / TL Logic

FOC/TL is free of charge for the client, but may create real cost for the company.

FOC/TL costs must be distributed among paying pax.

The system must distinguish:

1. **Per-person costs** that normally apply to FOC/TL:
   - hotel
   - meals
   - museums
   - water
   - visa, if applicable
   - other per-person included services

2. **Group costs** that should not increase because of FOC/TL:
   - transport
   - guide service
   - fixed group services
   - group-level expenses

The user must be able to manually adjust FOC/TL cost because some services may be free for the TL.

Example:

- TL cost calculated as 480 USD
- hotel gives TL room free of charge
- user reduces TL cost manually
- system logs the change

The system must support 0, 1, 2 or more FOC/TL persons.

### 10.7 Single Supplement

Single supplement must be calculated separately.

It can also have markup.

Example:

```text
SS cost → SS selling supplement
```

The user may apply percentage markup or manual override.

### 10.8 Children

Child policy must be flexible.

The Sales Itinerary may show general child policy, but actual pricing may depend on hotel and service rules.

The system must support:

- age ranges
- free of charge
- percentage reduction
- fixed discount
- no discount
- child with extra bed
- child without extra bed
- child sharing with 1 adult
- children counted in transport capacity
- children counted or not counted in some entrance/meals rules

If child policy from Sales template conflicts with actual hotel/supplier rules, the system must warn and allow manual decision.

### 10.9 Transport Selection

In MVP:

- vehicle type may be suggested automatically by pax range
- transport cost is entered manually

Default vehicle logic can be configured.

Example default:

```text
1–4 pax → Sedan / Van
5–10 pax → Sprinter
11–19 pax → Midi bus
20+ pax → Big bus
10 pax → may have dual price, e.g. Sprinter and Midi/Coach
```

But this must remain flexible.

The user must be able to assign any vehicle type to any pax range after confirming the warning.

### 10.10 Rate Validity

Every supplier rate should have:

- start date
- end date
- currency
- market/nationality, if relevant
- group/individual type, if relevant
- rate type
- creation/update date
- active/passive status
- notes

When recalculating, the system must use the relevant active rate for the requested dates.

### 10.11 Pricing Snapshot

Every quotation version must store a pricing snapshot.

A snapshot preserves:

- rates used
- exchange rates used
- markup rules
- manual overrides
- pax tiers
- FOC count
- selected hotel options
- selected meal assumptions
- selected transport assumptions
- generated selling prices

This allows old offers to be reviewed later.

---

## 11. Dashboard / All Groups

Dashboard is the main operational screen.

It must show reservations/orders, not every quotation.

Quotations belong to the quotation/CRM history and follow-up area unless converted into reservations.

### 11.1 Dashboard Columns

Recommended columns:

- dates
- reservation code
- partner/client
- partner country
- tour type
- route
- offices involved
- pax
- service confirmation status
- payment status
- invoice status
- start countdown
- attention flag
- reservation status
- owner/user

### 11.2 Date Logic

The general date range of a reservation must include the earliest and latest service date for any participant.

Example:

Main group:

```text
1 July arrival
5 July departure
```

One passenger extends:

```text
8 July departure
```

Reservation dashboard date range:

```text
1–8 July
```

### 11.3 Reservation Code Logic

Reservation code is separate from program code.

Example reservation code:

```text
WGN030726-2C
```

Possible logic:

- partner short code
- start date
- number of countries
- optional suffix

If a tour has one country only, the `1C` suffix may be omitted.

### 11.4 Partner Country Code

The system should auto-assign country code based on partner country, but allow manual override.

Examples:

- Hong Kong → HK
- Vietnam → VN
- Indonesia → ID
- Thailand → TH

Manual override is needed because a partner from one country may send a group from another country.

### 11.5 Route Logic

Route shows in/out airports/cities.

Example:

```text
GYD → TBS
```

System may suggest arrival/departure airport based on first/last city, but user can override.

If selected city has no airport, system may default to the capital airport of that country.

Flight number and time are entered manually when received from the partner.

### 11.6 Pax Display

Examples:

```text
40
40+1
12(3)+1
```

Meaning:

- `40` = 40 paying pax
- `+1` = one FOC/TL
- `12(3)+1` = 12 total pax including 3 children, plus one FOC/TL

### 11.7 Service Confirmation Display

Example:

```text
3/6
```

Means 3 of 6 services confirmed.

Color logic:

- green = all services confirmed
- orange = some confirmed, some pending
- red = missing supplier/cost/critical issue

In joint operations, hover/floating details should show per office:

```text
AZE 1/3
GEO 2/3
```

### 11.8 Payment Display

Payment status:

- no payment
- partial payment with percentage
- full payment

If the invoice amount and received amount differ by a small bank-charge amount, the user may mark it as Full Payment within tolerance.

Default tolerance should be configurable. The brief suggests allowing this when the difference is up to 5%.

### 11.9 Invoice Display

Invoice status:

- not created
- created
- sent
- not sent
- revised
- paid
- partially paid

User can manually switch sent/not sent if necessary.

If invoice is created while some net/sale values are zero, the system must warn but allow the user to continue.

### 11.10 Start Countdown

Shows how many days remain before tour start.

Suggested color logic:

- more than 9 days: grey
- 9–4 days: orange
- 3 or fewer days: red

### 11.11 Attention Filter

Attention filter must show reservations that require action.

Examples:

- reservation created 2+ days ago but not all services confirmed
- less than 7 days to arrival and payment not 100%
- 3 or fewer days to arrival and services not fully confirmed
- manually marked as Attention
- missing cost
- missing supplier
- flight details missing close to arrival
- rooming missing close to arrival

Other filters:

- Deposit / partial payment
- Inquiries / unconfirmed services
- Completed but not archived
- Cancelled with unresolved payments or penalties

---

## 12. Reservation Card

The Reservation Card is the operational heart of the system.

It should contain:

- reservation header
- partner/client
- quotation source, if any
- program template source, if any
- office owner
- joint offices
- dates
- route
- flight details
- pax
- passengers
- children
- FOC/TL
- rooming
- hotels
- itinerary days
- service lines
- suppliers
- confirmations
- finance
- commissions
- notes
- documents
- audit log

### 12.1 Reservation Creation

A reservation may be created:

1. from a Won quotation
2. manually/directly without prior quotation

If created from a quotation:

- quotation status becomes Won
- pricing snapshot is copied into reservation
- itinerary structure is copied
- placeholders remain until finalized
- user assigns real suppliers

### 12.2 Passenger Creation

At initial stage, passengers may be created as:

```text
NO NAME 1
NO NAME 2
...
```

Later the user can enter:

- title
- first name
- last name
- date of birth
- passport number
- passport expiry date
- nationality
- notes

AI name-list reader is future feature.

MVP may support manual entry and/or simple Excel import if feasible.

### 12.3 Rooming

Rooming is mandatory because hotels need to know who stays with whom.

The system must support:

- SGL
- TWN
- DBL
- TRPL
- DBL + EXB
- family room
- suite
- custom room type

Rooming must map passengers to rooms.

If room count and passenger count do not match, the system must warn but may allow user to proceed with warning.

### 12.4 Services

Every itinerary/service item must be connected to service lines.

Services may be:

- automatically copied from sales itinerary/program template
- manually added
- manually edited
- manually removed, if user has permission

If a service needs a supplier and supplier is missing, system must warn.

If a service cost is missing, the service cannot be marked confirmed.

### 12.5 Confirming a Service

A service can be confirmed only if required information is present.

At minimum:

- supplier assigned, if applicable
- cost entered or valid rate selected
- date/time present
- quantity/pax logic present

The user manually marks service as confirmed after supplier confirmation.

Automatic supplier confirmation is future feature.

### 12.6 Internal Notes

Reservation notes:

- note for own office only
- note for joint operation
- future: supplier-specific notes
- private finance note
- guide operation note

Private notes must respect permissions.

---

## 13. Joint Office Operations

The system must support multi-country joint operations.

Example:

- Baku office owns the reservation
- Georgia office is joint office
- Armenia may be handled by Georgia office

### 13.1 Ownership

A reservation has one owner office.

Owner office controls:

- default branding
- default invoice template
- main partner communication
- default document letterhead

But joint offices can add and manage their own service lines.

### 13.2 Visibility Rules

Baku user can see:

- Georgia office services
- Georgia sale prices
- operational details needed for full itinerary

Baku user cannot see:

- Georgia private cost notes
- Georgia internal private notes
- restricted supplier finance details, unless permitted

Georgia user follows the same logic for Baku data.

Admin can see everything.

### 13.3 Documents

Default document output uses owner office branding.

But a joint office may generate documents with its own office details if needed.

### 13.4 Invoices

Default invoice may include all joint-office sales prices.

For inter-office reconciliation, a user may generate invoice/report for only their office services.

---

## 14. CRM Module

This module is lightweight and internal.

It is not the center of the product.

### 14.1 Partner List

The CRM module must show partners/clients with:

- short code
- full name
- country
- city
- type: B2B / B2C
- active/passive
- contract status
- contract expiry
- credit terms
- template/brand
- notes
- number of quotations
- number of won reservations
- conversion ratio, future or report-level

### 14.2 Contacts

Contacts must be reusable across organizations.

A contact can move from one company to another.

The system should preserve contact history:

```text
Person worked at Hotel A
Later moved to Hotel B
```

Contact fields:

- first name
- last name
- position
- mobile
- email
- date of birth
- birthday reminder
- notes
- organization history

This contact logic applies not only to CRM but also hotels, restaurants, transport suppliers and other suppliers.

### 14.3 Quotation History

Each partner must show:

- all quotation requests
- quotation versions
- sent dates
- follow-up dates
- status
- offered price
- route
- pax
- won/lost result
- notes

This is important because a calculation is not a reservation but must still be saved.

---

## 15. Hotels Module

Hotels module stores hotel data, room types, rates, contract information and restrictions.

### 15.1 Hotel List

Hotel list should show:

- hotel name
- country
- city
- category/star
- room count
- active/passive
- note
- contact summary

Filters:

- country
- city
- star/category
- active/passive
- contract availability
- market/nationality
- rate availability

### 15.2 Hotel Main Data

Hotel fields:

- hotel name
- website
- address
- phone
- country
- city
- star/category
- room count
- notes
- active/passive

Star/category options:

- 2*
- 3*
- 4*
- 5*
- Boutique
- Hostel
- Apart
- HV
- Homestay

Future:

- Google Maps coordinates

### 15.3 Hotel Contacts

Up to 15 contacts per hotel in MVP is acceptable.

Contact fields:

- first name
- last name
- position
- mobile
- email
- date of birth
- birthday reminder
- notes

### 15.4 Room Types

Room types must be defined.

Examples:

- STD
- Deluxe
- Family
- Suite

Only Admin may create global room type definitions.

Authorized office staff may assign existing room types to hotels and enter rates.

### 15.5 Occupancy Options

For every hotel room type, define allowed occupancy options.

Examples:

- SGL
- DBL
- TWN
- DBL + EXB
- TRPL

Different hotels may allow different occupancy options.

### 15.6 Hotel Rates

Hotel rates should support:

- validity start date
- validity end date
- currency
- room type
- occupancy type
- meal plan
- group/individual rate
- market/nationality
- rate type
- cancellation policy
- payment deadline
- active/passive
- notes

Rate types:

- Regular
- Check-in based
- ROH

### 15.7 Regular Rate Logic

If a reservation overlaps multiple valid regular rates, the system must calculate per night using the rate valid for each night.

Example:

- 23–25 July: SPO rate 80
- 26–27 July: contract rate 100
- stay 23–28 July = 5 nights
- calculate each night separately

Hotel cost is based on nights, not departure day.

### 15.8 Check-in Based Rate Logic

If rate is check-in based, the rate valid on check-in date may apply to the entire stay, depending on rate configuration.

### 15.9 ROH Rate Logic

ROH rate applies without specifying exact room type, usually for special offers.

### 15.10 Latest Rate Priority

If multiple rates apply to the same date, the newest entered applicable rate should have priority unless manually overridden.

### 15.11 Group vs Individual Rates

Hotels often use:

- individual rate under 10 rooms
- group rate from 10 rooms and above

The system should select automatically based on room count, but the user can manually override.

### 15.12 Market/Nationality Rates

Hotel rates may depend on market/nationality.

Example:

- China market: 100 AZN
- India market: 120 AZN

If no nationality is selected, the rate may apply to all markets.

### 15.13 Child Discounts

Child discount table appears only if child discount is enabled.

Example rows:

- 0–3 free
- 4–9 50% or fixed discount
- 10–12 25% or fixed discount

The system must support both percentage discount and fixed amount discount.

### 15.14 Stop-Sale / Availability

In MVP, if stop-sale or availability data exists, the system must use it and warn/block according to settings.

If data does not exist, the system should not block work. It should warn that availability is unknown.

---

## 16. Restaurants Module

### 16.1 Restaurant List

Restaurant list should show:

- restaurant name
- country
- city
- cuisine type
- maximum capacity
- show availability
- halal status
- number of menus
- cheapest menu price
- commissionable status
- note
- active/passive

Filters:

- country
- city
- cuisine
- halal status
- capacity
- show availability
- active/passive
- cheapest menu price

Cuisine examples:

- Asian
- Western
- National
- Bar/Pub
- Indian
- Turkish
- Haute cuisine
- Catering
- Slavic
- Fast-food
- Other

### 16.2 Restaurant Data

Restaurant fields:

- name
- country
- city
- address
- phone
- email
- website
- cuisine types
- maximum capacity
- show availability
- halal status
- commissionable status
- notes
- active/passive

Halal options:

- Not halal
- Halal available
- Fully halal

Default is Not halal.

### 16.3 Restaurant Contacts

Similar contact logic as hotels.

### 16.4 Menu Data

A restaurant may have multiple menus.

Menu fields:

- menu name
- menu type: set / buffet
- cuisine type
- meal applicability: lunch / dinner / both
- cost per person
- currency
- price validity
- group minimum pax
- price for under-minimum pax, if available
- guide meal free rule
- menu content text
- active/passive
- notes

### 16.5 Under Minimum Pax Logic

Many menu prices are valid only for 10+ pax.

If group pax is below the menu minimum and no price exists, the system should ask for manual price.

The system may ask:

```text
Save this manual price as default for this pax count until a selected validity date?
```

### 16.6 Guide Meal Rule

Some restaurants provide free guide meal above a minimum group size.

Menu must allow configuration:

```text
Free guide meal if group is at least X paying pax
```

### 16.7 Commissionable Restaurant Logic

If a tour visits a restaurant without prepaid menu cost, it may be commissionable.

Example:

- group visits restaurant
- clients pay themselves
- restaurant pays commission to DMC
- commission is entered after visit
- commission becomes operational profit of that reservation

This must be reflected in reservation P/L and reports.

---

## 17. Transport Module

### 17.1 Vehicle Types

Vehicle type fields:

- name
- maximum capacity
- default category
- notes
- active/passive

Examples:

- Sedan
- Van
- Sprinter
- Midi-bus
- Coach
- Big bus

### 17.2 Transport Suppliers

Transport supplier fields:

- company name
- country
- city
- address
- phone
- email
- legal details
- contacts
- notes
- active/passive

Contacts may include:

- first name
- last name
- mobile
- note

### 17.3 Pricing in MVP

In MVP, transport cost is manual during quotation/reservation.

Vehicle type can be suggested based on pax, but cost is manual.

Future versions may calculate transport cost automatically.

### 17.4 Capacity Warning

If a vehicle capacity is lower than pax count, the system must warn but allow user override.

Reason:

- not all passengers may use the service
- custom arrangements may exist

---

## 18. Guides Module

### 18.1 Guide Data

Guide fields:

- first name
- last name
- nickname
- date of birth
- languages
- license/certificate status
- guide-driver availability
- hometown
- private notes
- rating 1–10
- active/passive

Only Admin can set rating.

Required minimum:

- first name
- last name
- hometown

### 18.2 Guide Filters

Filters:

- language
- rating
- guide-driver
- hometown
- active/passive

### 18.3 Guide Rates

Every guide may have own rates by service type.

Examples:

- full-day guiding
- half-day guiding
- airport transfer guide
- guide-driver full day
- guide-driver transfer

Rate fields:

- service type
- currency
- amount
- validity dates
- notes

### 18.4 Guide Expenses

Guide expenses may include:

- accommodation
- meals
- intercity travel
- other expenses

In MVP, these should be internal service lines or internal cost lines. They must be visible in cost/profit but not shown to client unless explicitly configured.

Default for out-of-town guiding:

- guide receives allowance and arranges own accommodation

Alternative:

- guide stays with group in same hotel

User must be able to choose.

---

## 19. Landmarks Module

Landmarks include museums, monuments, cultural sites, natural attractions and other points of interest.

### 19.1 Landmark Data

Fields:

- country
- city/area
- name
- type
- paid/free
- entrance fee
- currency
- text description
- working days
- closed days
- approximate visit duration in minutes
- guide free/paid
- driver free/paid
- own museum guide required/optional
- own museum guide cost
- active/passive
- notes

### 19.2 Description Text

Landmark description text is used automatically in Sales Itinerary / itinerary text.

### 19.3 Working Days

When an itinerary places a landmark on a closed day, the system must warn.

### 19.4 Duration

Duration is important for the visual itinerary constructor.

A longer visit should have a larger block in the timeline.

### 19.5 Own Museum Guide

Some museums require or offer their own guide.

If enabled, own guide cost must be added to service cost and divided correctly.

### 19.6 Combined Tickets

Combined Ticket is a mini-module inside Landmarks.

Example:

- Ateshgah + Yanardag separately = 15 + 15 = 30
- combined ticket = 25

The system must allow creating combinations of landmarks with combined price.

When itinerary contains landmarks that match a combination, system asks:

```text
Apply combined ticket price?
```

If yes, individual ticket costs are not used for that quotation/reservation and combined ticket cost is used.

---

## 20. Finance Module

Finance in MVP is operational finance, not tax accounting.

### 20.1 Finance Must Track

- client invoices
- invoice lines
- client payments
- payment dates
- partial payments
- payment currency
- bank charges
- full payment tolerance
- supplier payable amounts
- supplier payments
- supplier payment dates
- unpaid balances
- cancellation penalties
- commissions
- reservation-level profit/loss
- office-level profit/loss
- joint-operation internal reconciliation

### 20.2 Client Payment History

Each payment record should include:

- reservation
- invoice
- payer/client
- amount
- currency
- exchange rate, if needed
- date
- payment method
- bank/reference note
- created by user
- notes

### 20.3 Supplier Payment History

Each supplier payment record should include:

- supplier
- reservation
- service line(s)
- amount
- currency
- date
- payment method
- paid by office
- created by user
- notes

The system must show:

- total payable
- paid amount
- remaining balance
- payment history

### 20.4 Full Payment Tolerance

If invoice total and received amount differ by small bank charges, user can mark as full payment.

Example:

```text
Invoice: 20,000 USD
Received: 19,950 USD
Difference: 50 USD
User marks as Full Payment
```

The difference must remain visible as bank charge/shortfall adjustment.

### 20.5 Multi-Currency

Every financial record must preserve original currency.

Management reporting currency is USD.

Exchange rate must be stored as a snapshot at calculation/payment time.

### 20.6 Commissions

Restaurant, shop and other commissions are operational profit of the specific reservation.

Commission categories:

- Restaurant commission
- Shop commission
- Other commission

Fields:

- reservation
- commission type
- supplier/shop/restaurant
- amount
- currency
- date
- notes
- entered by user

Commission affects reservation P/L and reports.

### 20.7 Cancellation Finance

Cancelled reservations must keep financial data.

The system must allow recording:

- supplier cancellation penalty
- amount charged by supplier to us
- amount charged by us to partner
- partner payment status
- supplier payment status
- final cancellation profit/loss

Cancelled reservations must not be deleted or financially erased.

---

## 21. Invoice Module

Invoice generation in MVP should be simple.

The uploaded invoice example includes:

- invoice number
- invoice date
- tour code
- customer ID
- description lines
- quantity
- unit price
- line total
- total amount
- beneficiary details
- bank details
- SWIFT
- correspondent bank details
- company address and phone

### 21.1 Invoice Lines

Invoice should have a default structure, but user can edit before sending.

Default lines may be generated from reservation/service grouping.

Examples:

- Ground services
- Hotel accommodation
- Dinner
- Transfers
- Additional services
- Flight tickets
- Visa services

The user must be able to:

- rename lines
- merge lines
- split lines
- change quantity
- change unit price
- hide internal details
- add manual line
- delete line
- preview before export

### 21.2 Invoice Warnings

If invoice is generated while a service has zero net or sale price, system warns but allows.

### 21.3 Invoice Status

Statuses may include:

- Draft
- Created
- Sent
- Revised
- Partially Paid
- Paid
- Cancelled

---

## 22. Documents in MVP

The system must generate the following documents:

1. Sales Itinerary / Quotation
2. Final Itinerary
3. Invoice
4. General Voucher for the whole tour
5. Rooming List
6. Guide Operation Sheet

### 22.1 Sales Itinerary

Commercial document for partner.

Must support:

- branding template
- day-by-day programme
- package includes/excludes
- pricing tables
- pax tiers
- hotel options
- child policy
- remarks
- validity text

### 22.2 Final Itinerary

Operational confirmed document.

Must support:

- flights
- confirmed hotels
- guides
- emergency contacts
- transport details
- restaurants and menus
- final day-by-day programme

### 22.3 Voucher

MVP voucher is one general voucher for the whole tour.

It may include:

- partner/client
- reservation code
- tour dates
- pax
- included services
- hotel summary
- emergency contacts
- company details
- notes

### 22.4 Rooming List

Must show:

- room number/line
- room type
- passenger names
- title
- passport info, if entered
- special notes
- check-in/check-out hotel data

### 22.5 Guide Operation Sheet

Must show guide-facing operational information:

- date/day
- timing
- itinerary
- restaurants
- menus/meal notes
- hotel data
- transport/driver info
- pax
- rooming summary, if needed
- emergency contacts
- special notes
- private guide instructions

---

## 23. Reports Module

Reports should be simple but flexible.

### 23.1 Required Report Types

MVP reports should include:

- Sales / quotation report
- Quotation conversion report
- Partner performance report
- Reservations by date
- Reservations by partner
- Reservations by country/route
- Profit/loss by reservation
- Profit/loss by partner
- Profit/loss by office
- Supplier payable report
- Supplier payment history report
- Client receivable report
- Client payment history report
- Commission report
- Cancelled reservations report
- Unconfirmed services report
- Upcoming arrivals report
- Completed not archived report

### 23.2 Filters

Reports must support filters such as:

- date range
- partner
- country
- route
- office
- supplier
- service type
- status
- currency
- user/owner
- quotation status
- reservation status

### 23.3 Export

Reports should be exportable to Excel/CSV and printable/PDF later.

---

## 24. Users and Rights

Default roles:

- Admin
- Master
- Supervisor
- Regular
- Finance

### 24.1 Admin

Admin has full access.

Admin can:

- see everything
- edit confirmed/completed costs
- manage users
- manage roles
- see all private notes
- see all office costs
- set guide ratings
- change critical settings
- access audit logs

### 24.2 Master

Master has broad access except Admin-only settings.

Can access most operational and financial data according to office rules.

### 24.3 Supervisor

Similar to Master but cannot see CRM and Finance sections unless allowed by configuration.

### 24.4 Regular

Operational user.

Can:

- create/edit reservations before confirmation rules restrict them
- assign services
- update service confirmations
- use modules as allowed

Cannot:

- create global definitions/prices if not permitted
- see Reports
- see Finance
- access sensitive/private costs where restricted

### 24.5 Finance

Finance role has Regular operational access plus Finance and Reports access.

### 24.6 Office Access

Office visibility is separate from user role.

A user may belong to one or more offices.

Joint-office visibility rules apply regardless of role, except Admin.

---

## 25. Audit Log

Every important change must be logged.

Audit log must record:

- user
- date/time
- entity type
- entity ID
- field changed
- old value
- new value
- reason/comment, if entered
- office
- IP/device later if needed

Must log changes to:

- cost
- sale price
- supplier
- confirmation status
- payment
- invoice
- cancellation penalty
- commission
- rooming
- pax
- quotation version
- manual pricing override
- use of expired/old rate

---

## 26. Settings

System settings should include:

- archive days after completion: default 14
- default quotation validity text: default 30 days
- default management currency: USD
- allowed currencies
- default exchange rate source/manual input
- full payment tolerance
- default pax tier presets
- default vehicle selection rules
- default meal durations
- default document templates
- default roles
- countries/cities/airports
- company/office details
- bank details for invoices
- branding templates

---

## 27. Important Business Scenarios

### Scenario 1: Quotation Is Not a Reservation

Wingon Travel asks for a price.

User creates quotation and sends Sales Itinerary.

No booking yet.

The quotation remains in Wingon Travel history with status `Sent`.

Later user follows up.

If confirmed, it becomes reservation and quotation becomes `Won`.

If not, it can become `Lost` or `Expired`.

### Scenario 2: Reusing an Old Program

Partner asks to update last year's Azerbaijan–Georgia–Armenia 9D8N offer.

User opens saved Program Template.

If itinerary does not change, user clicks Recalculate, enters new dates, system creates new quotation version with current prices.

If itinerary changes, user edits first, then recalculates.

### Scenario 3: Custom Pax Request

Default tiers include 25+1.

Client asks for 23+1.

User edits tier to 23+1 and recalculates.

Only this quotation is affected.

### Scenario 4: Dual Vehicle Option

For 10+1, user wants to show two transport options:

- Sprinter
- Midi/Coach

System calculates both as separate pax rows/options.

### Scenario 5: One Passenger Extends Stay

Main group departs on 5 July.

One passenger departs on 8 July.

Dashboard date range is 1–8 July, but main group services end on 5 July.

### Scenario 6: Missing Cost

Transport service is added but supplier cost is missing.

Reservation can be saved.

Service cannot be confirmed.

Dashboard shows warning.

### Scenario 7: Bank Charges

Invoice is 20,000 USD.

Received amount is 19,950 USD.

Difference is small and within tolerance.

User marks full payment.

Difference remains visible as bank charge/adjustment.

### Scenario 8: Cancelled Reservation With Penalties

Reservation is cancelled.

Hotel charges cancellation penalty.

DMC charges partner a cancellation fee.

System records supplier penalty, partner penalty, payments and final cancellation P/L.

### Scenario 9: Commissionable Restaurant

Group goes to a restaurant without prepaid menu.

Tourists pay themselves.

Restaurant later pays commission.

User enters commission under reservation.

It increases reservation profit and appears in commission report.

### Scenario 10: Sales to Final Conversion

Sales Itinerary says:

```text
Local lunch
4-star hotel or similar
```

Final Itinerary says:

```text
Restaurant: Novbahar
Menu: Local Azerbaijani Menu
Hotel: Wyndham Baku
```

The system must support this transition.

### Scenario 11: Landmark Closed

User places a museum on a day when it is closed.

System warns.

User can change date/order or override with note.

### Scenario 12: Joint Operation

Baku office owns a reservation.

Georgia office adds Georgia services.

Baku sees sale prices and operational details but not Georgia private cost notes.

Admin sees everything.

---

## 28. Recommended Data Model Entities

This is not a final database schema, but Claude should use this as a conceptual data model.

Core entities:

- Office
- User
- Role
- Partner
- Contact
- ContactOrganizationHistory
- QuotationRequest
- QuotationVersion
- ProgramTemplate
- Reservation
- ReservationStatusHistory
- Passenger
- Room
- RoomAssignment
- ItineraryDay
- ItineraryItem
- ServiceLine
- Supplier
- Hotel
- HotelRoomType
- HotelRate
- Restaurant
- RestaurantMenu
- TransportSupplier
- VehicleType
- Guide
- GuideRate
- Landmark
- CombinedTicket
- Invoice
- InvoiceLine
- ClientPayment
- SupplierPayment
- Commission
- CancellationPenalty
- Currency
- ExchangeRateSnapshot
- DocumentTemplate
- GeneratedDocument
- AuditLog
- SystemSetting

---

## 29. UI/UX Principles

The system must be practical for real office staff.

UI should be:

- clean
- simple
- fast
- not overloaded
- readable on large screens
- usable in a busy operations office
- clear with warnings and statuses
- focused on action

Avoid:

- unnecessary CRM sales pipeline
- lead scoring
- excessive dashboards without operational value
- too many hidden tabs
- overcomplicated workflows
- forcing perfect data entry too early

The system should allow saving drafts while warning about missing data.

---

## 30. Development Guidance for Claude

Before designing or coding any module:

1. Analyze the business logic.
2. Identify missing rules and edge cases.
3. Ask necessary questions.
4. Suggest improvements.
5. Clearly separate confirmed requirements from suggestions.
6. Only then design or code.

Do not invent business rules when unclear.

When building modules:

- keep modules independent but connected
- use a clean shared data model
- make pricing engine separate and reusable
- make document generation template-based
- log important changes
- design for future email/supplier automation
- keep MVP realistic

---

## 31. Future Features / V2

Possible future features:

- Google Maps integration
- Auto Arrange Day
- travel time calculation
- route optimization
- supplier email integration
- supplier portal
- automated supplier confirmations
- AI name-list reader/OCR
- advanced Excel import for rooming lists
- tax accounting
- VAT/ƏDV logic
- B2B partner portal
- branded partner proposals
- multi-language documents
- WhatsApp/email reminders
- advanced BI dashboard
- automatic rate import
- availability/allotment management
- advanced MICE module
- seating plans / conference hall setup
- equipment management
- Google Calendar integration
- accounting software integration

---

## 32. Final Reminder

The most important product truth:

> This is an Incoming Agency / DMC operations automation system.  
> CRM is only a small supporting module.  
> Quotation is not a reservation.  
> Pricing must be flexible.  
> Sales Itinerary and Final Itinerary are different.  
> Old calculations must be preserved.  
> Recalculate creates a new version.  
> Financial truth must remain visible even for cancelled reservations.  
> The system must be modular and ready for future growth.


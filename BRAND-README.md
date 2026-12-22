# Modern Dry Cleaners — POS (branded build)

Build date: 19 Nov 2026 · brand bundle version `2026.11.19-mdc1`

---

## 1. What was done

| Area | Change |
|---|---|
| **Brand logo** | Your artwork is now bundled inside the app (no manual upload needed) and is the default everywhere: login screen, boot/loading screen, invoices, thermal receipts, portal, PWA icon. |
| **Brand "lock"** | Settings → Shop Information shows a 🔒 **LOCKED BRAND** badge. "Remove" was replaced by **↺ Restore Brand Logo**, which always brings your official art back. Any custom logo needs the IT Admin password to save, and an empty/legacy logo falls back to your brand automatically. |
| **Shop details** | Name, address, phone, WhatsApp are pre-loaded in every profile (fresh install *and* browsers that already had old data). |
| **Shop timings** | Winter / Summer schedule + Sunday closed, shown on invoices and the customer portal. Editable in Settings → Shop Information → *Shop Timings*. |
| **Portal hours** | The portal's Open/Closed badge parses the daily schedule (Mon–Sat 9:00 AM – 8:00 PM, Sunday Closed). |
| **Theme colours** | App accent recoloured from the generic blue `#4f7cff` to Modern navy `#0B3F80` + teal `#0E9AD2`. |
| **Wording** | "Laundry POS" / "Mr Laundry" / leftover owner names removed from UI, invoices, WhatsApp templates and terms. |
| **PWA** | `manifest.json` + service worker now point at the new icons; cache version bumped so old clients refresh. |

## 2. Shop details used

```
Modern Dry Cleaners
Z-45, Memon Co-operative Housing Society, Karachi
Phone     : 021-34388398
WhatsApp  : 0342 8096622
```

**Timings (printed on invoices / portal)**

```
WINTER TIMINGS
Mon-Sat: 8:00 AM - 1:00 PM  |  2:00 PM - 7:30 PM (Friday)

SUMMER TIMINGS
Mon-Sat: 9:00 AM - 1:00 PM  |  2:00 PM - 8:00 PM (Friday)

Sunday: Closed
```

> Friday's break (1:30 PM – 2:00 PM) is written into the printed timings text.
> The portal's live Open/Closed badge uses the daily line schedule and ignores the
> one-hour break, because the parser handles a single open–close range per day.

## 3. Files that hold the brand

| File | Purpose |
|---|---|
| `assets/img/brand-logo.png` | Official lockup (hanger + "Modern DRY CLEANERS"), white background, 900 px wide — used on login, boot screen, invoices |
| `assets/img/logo.png` | Square 512×512 icon for the PWA / app icon / compact loader |
| `assets/js/client-config.js` | Shop name, tagline, address, phone, WhatsApp, timings, brand colours |
| `assets/js/db.js` → `BRAND` | The locked brand constants + auto-migration of old profiles |
| `Modern Dry Cleaners - Brand Sheet.pdf` | One-page brand sheet (lockup, icon, palette, details, timings) |

### To change the logo later
1. Settings → Shop Information → **📤 Replace Logo** → pick the file → **💾 Save All Settings** (IT Admin password required).
2. To revert: **↺ Restore Brand Logo** → **Save All Settings**.
3. To change the *bundled* default for all new installs: replace `assets/img/brand-logo.png`
   (and `assets/img/logo.png` for the icon), then bump `CACHE_NAME` in `sw.js`.

## 4. Login & credential security

Credentials are **not stored anywhere in readable form**:

| What | Where it lives now |
|---|---|
| POS user passwords | Hashed verifier only, in `localStorage.mdcVaultV1` (PBKDF2-SHA256, 150k iterations, per-user salt) |
| IT Admin password | Hashed verifier in `mdcCodeVaultV1` slot `itadmin` (seeded on first unlock) |
| Master Recovery Code | `pbkdf2$…` verifier in settings (`masterRecoveryCodeHash`) |
| Live Dashboard PIN | Hashed verifier in `mdcCodeVaultV1` slot `livepin` (set on first visit) |
| Session | `sessionStorage` only — never mirrored to IndexedDB |

`DB.login()` is asynchronous and verifies through `MDC_VAULT`; `users[]` records no longer
have a `password` field at all (older profiles are scrubbed on first load, and their plaintext
passwords are moved into the vault automatically).

**First-run credentials are in the separate hand-over document, not in the code.**
Change them right after the first login:
* POS password → Users page → edit user
* IT Admin password → Settings → 🔐 Password & Credential Security → *Change IT Admin Password*
* Live PIN → first visit to `live.html`

### DevTools deterrence (assets/js/guard.js)
* F12, Ctrl+Shift+I/J/C/K, Ctrl+U, Ctrl+S are swallowed; right-click menu is disabled
* console data dumps are muted so nothing sensitive can be read casually
* if a devtools window is detected while signed in, the session is *soft-locked*
  (returns to login, data untouched — staff just sign in again)
* honest limit: a web page cannot truly disable F12; the real protection is that there is no
  readable password left to find. A server-side login (Firebase Auth / PHP+MySQL) is the only
  complete answer, and `DB.login()` is already the single place to swap.

## 5. Running it

It is a static site — no server needed for daily use.

* **Local:** open `index.html` in Chrome/Edge (service worker is skipped on `file://`).
* **Recommended:** host on any static host (GitHub Pages, Netlify, Hostinger) or copy the folder
  to the counter PC and serve it from IIS/XAMPP so the PWA + service worker work.
* **Customer portal:** `portal.html` · **Live owner dashboard:** `live.html` · **Reviews:** `reviews.html`

Data lives in the browser (localStorage / IndexedDB) with optional Google Drive + cloud sync
configured from Settings — no change needed for the rebrand.

---

## 6. Thermal printing (logo + "prints too big" fix)

**Default print setup now saved in the app** (apply on load, no clicking needed):

| Setting | Value |
|---|---|
| Paper | 80 mm roll (576 dots) |
| Logo width | **70 % of paper** → printed 38.8 mm × 20 mm |
| Logo height cap | **20 mm** (stops a tall lockup eating the receipt) |
| Margin | 2 mm |
| 1-bit logo | ON — pure black & white, transparency flattened, thin lines kept |
| Body font | 13 px, receipt width 360 px |

**What was wrong before**

1. The logo was sized as a % of the *printable* width, so "62 %" actually became ~74 % of the roll, and 100 % overflowed the edge.
2. The image was scaled with `max-width:100%` in print CSS, so a 400-dot bitmap was stretched to 576 dots — blurry, oversized, and grey on a 1-bit head.
3. If the processed black-and-white bitmap was not ready yet, the **raw colour logo** printed instead (big + washed out).
4. Logo height was only capped by `width × 0.55`, so tall artwork ran down the slip.

**What changed**

* Logo width is now clamped to the real printable area and sized in **millimetres** (`dots ÷ 8`, 203 dpi), so it is the same size on every receipt.
* A **height cap** (`invoiceLogoMaxMm`, default 20 mm) was added.
* The bitmap is downscaled in two stages (2× → final) before the 1-bit cut-off, which is what keeps `DRY CLEANERS` and the hanger outline crisp at 400 dots.
* Threshold is now 185 (was 165) with a **Print Darkness** selector — raise it for a faded printhead.
* Prints always wait for the processed bitmap (`THERMAL.prepare()` is awaited inside `printElement`), and every `img.inv-logo` in the print clone is replaced with the exact processed PNG at its mm size.
* The office copy now carries the same small logo (55 % of the customer size) so both slips look branded.

**Controls for the shop**

* Settings → **🖨️ Thermal Print Setup** card: shows the live values, plus
  **↺ Reset to Recommended** (70 % / 20 mm) and **↔ Wider Logo** (70 % / 26 mm).
* Settings → Invoice Customizer → *Brand Logo on Invoice (Thermal)*: width %, height cap, and print-darkness selectors, with a preview drawn on a mock **80 mm paper outline** showing the exact `mm × mm` that will print.

**Printer-side checklist (important)**

* In the browser print dialog: **Scale = Default (100 %)**, **Margins = None / Minimum**, and the receipt printer selected — margin/scale overrides are the #1 reason a thermal slip looks oversized.
* Windows driver: paper size = 80 mm (or 58 mm), "fit to page" OFF.

---

## 7. Invoice numbering (starts at 001)

Numbering is fully driven by **Settings → 🔢 Invoice Numbering**:

| Field | Default | Example |
|---|---|---|
| Prefix | `INV-` | can be empty, or `MDC-`, `DC/` etc. |
| Digits | `3` | 3 → `001`, 4 → `0001` |
| Start counting from | `1` | next invoice becomes `INV-001` |

**The counter only moves when an invoice is really created** (POS → confirm order).
Previewing, re-printing, "customer only" print, WhatsApp send, challan and the
thermal print test do **not** consume a number. So sample/demo receipts can never
push the client's live numbering forward — and if samples were entered anyway,
deleting them gives the number back automatically:

* Deleting the **highest** invoice returns its number to the pool (`reclaimInvoiceNo`).
* Middle numbers are never recycled, so duplicates cannot appear.
* **↺ Start Fresh at 001** button in Settings sets the counter back to 1, with a warning
  if invoices already exist.

Every screen (invoice modal, customer/office slips, WhatsApp text, orders list,
dashboard, ledger, claims, refunds, reports, portal search) now renders the number
through `DB.invoiceLabel(order)` / `DB.formatInvoiceNo(n)`, so changing the prefix
or digit count updates the whole system. Old records stored without a prefix
(`1024`) are displayed with the new format (`INV-1024`) and still searchable by
typing `1024`, `INV-1024` or `24`… the portal search accepts numeric input either way.

---

## 8. Pickup & Delivery — slots, captain WhatsApp, customer confirmation

Everything lives in **Pickup & Delivery** (POS) and **Request Home Pickup** (customer portal).

### 8.1 Time slots (portal + POS)

| Rule | Default | Where to change |
|---|---|---|
| Slots start this many hours from now | **2 hours** | Pickup & Delivery → ⚙️ Slot & WhatsApp Setup |
| Orders allowed per slot | **1** | same screen |
| Slot length | 120 min (2 h) | same screen |
| Working window | 10:00 – 20:00 | same screen |
| Open days | Mon–Sat (Sunday closed) | tick boxes on the same screen |
| Friday prayer break | 1:30 – 2:00 PM skipped | same screen |

Behaviour:

* At **10:30** the customer only sees **12 PM - 2 PM, 2 PM - 4 PM, 4 PM - 6 PM, 6 PM - 8 PM** —
  never a slot that starts less than 2 hours away.
* The moment one request is booked in a slot, **that slot disappears** from the portal list
  (and from the POS form). No 3–4 customers in the same 3 PM slot.
* A cancelled request gives its slot back automatically.
* If the whole day is full / closed / already too late, the customer sees a plain
  explanation ("All slots for this day are booked…", "We are closed on this day…").
* The slot is **re-checked again on submit**, so two people filling the form at the
  same time cannot both book the same slot — the second one is told it was just taken.

### 8.2 Captain (driver) gets the full job on WhatsApp

When a pickup request is assigned (**Assign Captain** → pick captain → **Assign & Send**), the
app opens WhatsApp on the **captain's saved number** with the complete job:

```
NEW PICKUP ASSIGNED
Modern Dry Cleaners

Request: #A1B2C3
Contact person: Bilal Khan
Contact number: 0333-1112223
Address: House 12, Street 4, DHA Phase 5
Pickup date: Thu, 19 Nov 2026
Time slot: 2 PM - 4 PM
Items/Notes: 2 suits + 1 coat

Please call the customer before leaving. Thank you!
```

The captain must have a phone number saved in the **Captains** tab — without a number the app
says so instead of opening an empty chat. After assigning, a **🧾 job sheet** window opens with
the same text, a **Copy** button and re-send buttons, so the office can forward it any time
(also available from the 🧾 button on every assigned row).

### 8.3 Customer gets a confirmation with the captain's details

At the same time the customer receives:

```
Hello Bilal Khan,

Your pickup request with Modern Dry Cleaners is *CONFIRMED* ✅

Pickup date: Thu, 19 Nov 2026
Time slot: 2 PM - 4 PM

Our captain will arrive at your door:
Name: Ali Raza
Contact: 0321-9876543
Vehicle: Honda CD70

He will call you before arriving. Thank you for choosing Modern Dry Cleaners! 🙏
```

Both messages are **on by default** and can be switched off per assignment (checkboxes in the
Assign dialog) or globally (⚙️ Slot & WhatsApp Setup). Wording is editable there too, using
placeholders: `{shop} {request} {name} {phone} {address} {date} {slot} {notes}` for the captain,
and `{name} {date} {slot} {captain} {captain_phone} {vehicle} {shop} {shop_phone}` for the customer.

> WhatsApp opens in a new tab with the message already typed — the person sending just presses
> send. Browsers may block two pop-ups in a row; if only one opens, use the 🧾 job sheet to
> re-send the other.

### 8.4 Files

* `assets/js/pickup-ops.js` — slot engine + WhatsApp message builder (new).
* `assets/js/pages/delivery.js` — Assign dialog, job sheet, manual form slots, setup screen.
* `portal.html` — `Request Home Pickup` uses the same engine.

---

## 9. Occasion themes — Pakistan gazetted holidays on screen

Koi bhi bara din aane se pehle **login screen** (aur customer portal) khud-ba-khud us
occasion ke rang mein aa jata hai. Kuch bhi manually on/off karne ki zaroorat nahi.

### 9.1 Kaise chalta hai

* Har occasion ki ek **date**, ek **theme** aur ek **window** hoti hai:
  `window = [date − 4 din … aakhri din]`.
* **Iqbal Day (9 Nov)** → theme **5 Nov se 9 Nov** tak. 10 Nov se normal branding wapas.
* **Eid-ul-Fitr** → Eid ke 4 din pehle se Eid ke aakhri din tak.
* **14 August** → 5 din pehle se; **25 December** → 5 din pehle se.
* Login screen par:
  * hero (left side) ka photo ki jagah occasion ka art + occasion ke rang,
  * sign-in card ke andar **greeting card** — English + اردو,
  * hero par ek **countdown chip**: `🖋️ Allama Iqbal Day · 09 Nov 2026 · 2 days to go`.
* Customer portal + reviews page par ek slim **greeting banner**.

### 9.2 Kaunse din shamil hain (default plan)

| Occasion | Date | Theme |
|---|---|---|
| Kashmir Solidarity Day | 5 Feb | Kashmir — mountains & green |
| Ramadan begins | 19 Feb 2026 · 8 Feb 2027 | Indigo lanterns |
| Eid-ul-Fitr | 20 Mar 2026 · 10 Mar 2027 | Emerald & gold crescent |
| Pakistan Day | 23 Mar | Green flag |
| Labour Day | 1 May | Red & steel |
| Eid-ul-Adha | 26 May 2026 · 17 May 2027 | Teal & sand |
| Youm-e-Takbeer | 28 May | Green rays |
| Ashura | 25 Jun 2026 · 15 Jun 2027 | Charcoal & crimson |
| Independence Day | 14 Aug | Green & white |
| Defence Day | 6 Sep | Olive & steel |
| Eid Milad-un-Nabi | 26 Aug 2026 · 15 Aug 2027 | Emerald & ivory |
| Iqbal Day | 9 Nov | Navy & gold |
| Quaid-e-Azam Day / Christmas | 25 Dec | Red, white & green |
| + New Year & Shab-e-Barat themes | optional | Midnight fireworks / night sky |

Islamic dates har saal ~11 din pehle aa jati hain, is liye 2027 ki dates plan mein
shamil hain aur un par **≈ approx** ka nishan hai — Cabinet Division / Ruet-e-Hilal
ke elaan ke baad Settings se date theek kar dein, theme usi din se shift ho jayega.

### 9.3 Settings → 🎉 Occasion Themes

* **Feature ON/OFF** — poora system band karna ho to yahan se.
* **Start how many days before** — default **4** (2 se 10 tak koi bhi).
* **Language** — English + اردو / sirf English / sirf اردو.
* **Customer portal** — banner portal par dikhana hai ya sirf login screen par.
* **Holiday plan table** — har occasion ka:
  * ✅ checkbox (us occasion ko band karein),
  * **date** (Eid ki date badalne ke liye),
  * **lead** (ye occasion kitne din pehle se),
  * **theme** dropdown (koi bhi theme kisi bhi occasion par),
  * **👁️ preview** (theme wahin dialog mein dikh jata hai),
  * **📄 duplicate** (agle saal ke liye draft).
* **➕ Apna event add karein** — shop anniversary, Eid sale, branch opening — naam,
  date, Urdu naam aur theme ke saath. Koi coding nahi.

### 9.4 Technical notes

* `assets/js/occasions.js` — themes (`THEMES`), holiday plan (`DEFAULT_PLAN`),
  greetings (`GREETINGS`) aur scheduling engine (`activeOn`, `windowOf`, `apply`).
  Sab art **inline SVG** hai — koi image download nahi, offline bhi chalta hai, print
  aur PDF export mein bhi same dikhta hai.
* Login screen ki sirf **styling** badalti hai — form, password check, security,
  invoice numbering aur pickup slots par koi asar nahi (regression tested).
* jab do occasions ki window overlap ho (jaise Ramadan → Eid), zyada ahem
  celebration jeet jati hai (Eid > Ramadan).
* Settings keys: `occasionThemes`, `occasionLeadDays`, `occasionLang`,
  `occasionPortal`, `occasionPlan`, `occasionPlanRemoved`.

---

## 10. Printing & "Save as PDF" — the blank-paper fix

### 10.1 Jo problem thi (client ki report)

Partial Delivery ka record hota tha, **Print Preview** par slip theek dikhti thi,
lekin **PDF save** karne par page **bilkul blank** aata tha.

### 10.2 Wajah

App ki stylesheet mein print ke liye ye rule hai:

```css
@media print {
  body * { visibility: hidden; }                  /* screen chhupa do  */
  #printArea, #printArea * { visibility: visible; }  /* sirf slip dikhao */
}
```

Ye rule live screen print karne ke liye bilkul theek hai. Lekin `printElement()`
ek **alag print window** kholta hai jismein slip akela hota hai — us slip ka
`#printArea` nahi tha. Is liye "sab kuch chhupa do" wala rule lag jata tha:
slip print window mein mojood thi (isi liye preview mein nazar aati thi) magar
paper/PDF par **invisible** thi → blank page.

Ye sirf Partial Delivery par nahi, **payment receipt, challan, purchase order,
claim slip, Z-report** — sab par hota tha.

### 10.3 Kya theek kiya

1. **Slip ab `#printArea` ke andar** print hoti hai + hard override
   `#printArea, #printArea * { visibility: visible !important; }` — koi bhi purana
   rule paper ko blank nahi kar sakta.
2. `printElement()` ab **sirf woh CSS copy karta hai jo paper par lagti hai**
   (`@media screen` blocks skip, `@media print` blocks keep) — print window halka
   aur clean.
3. `html, body` par bhi `visibility: visible !important`.
4. Print window ab **UTF-8** declare karta hai (•, ×, ⏳, اردو theek print hon).
5. Chhoti counter slips (`.inv-slip`) A4 PDF par bhi receipt-shape rehti hain —
   page ke corner mein squeeze nahi hotin.
6. `printElement()` ab `true/false` return karta hai; agar browser ne print window
   **block** ki ho to shop ko saaf message milta hai (pehle chup-chaap kuch nahi hota tha).
7. Partial delivery: record **pehle** save hota hai, phir slip print hoti hai —
   print fail ho jaye to bhi entry zaya nahi hoti.

### 10.4 Bonus — customer ka PDF bhi ab partial delivery dikhata hai

Portal par **📄 Invoice PDF** ab partially-delivered order par yeh bhi likhta hai:

```
PARTIAL DELIVERY — 3 pc diye gaye, 2 pc baqi
✅ DELIVERED TO YOU      • Shirt ×2  • Trouser ×1
⏳ PENDING — STILL IN SHOP • Shirt ×2  • Trouser ×1
🌀 RE-WASH (FREE)        • Trouser ×1
```

Pehle customer ke PDF par sirf poora invoice aata tha, split nahi.

### 10.5 Test

`printElement()` ka asli output PDF mein render kar ke verify kiya gaya:
Partial Delivery slip ka text + items PDF par mojood hain (pehle blank), aur
invoice / challan / PO / receipt paths bhi regression-tested hain.

---

## 11. Pickup & Delivery Charges — discount ke BAAD add hota hai

### 11.1 Client ki requirement (jaisi bataayi gayi)
> "Jab order book karte hain toh ek option ho for Pickup & Delivery Charges.
> Yeh option open rakhein, cashier khud charges add kareyga. Lekin yeh charges
> **after discount** show hon — aisa na ho ke delivery charges add karein aur
> phir total amount ke saath discount mein add ho jaye."

### 11.2 Kya banaya gaya
| Jagah | Kya milta hai |
|---|---|
| **POS cart** | Discount ke neeche alag amber (peeli) box: "Pickup & Delivery Charges" — number likhein, total foran update hota hai |
| **Booking screen (order book karte waqt)** | Wahi open field + quick buttons `Counter Pick (0)`, `Rs. 200 / 300 / 500`. Field khali chhod dein → koi charge nahi |
| **Summary box** | Lines: `Subtotal → Discount → Amount after discount → + Delivery Charges → TOTAL` |
| **Payment screen** | Total pehle se charge ke sath aata hai; charge alag line par bhi dikhta hai |
| **Invoice (customer + office copy)** | `Gross → Discount → Delivery Charges (+) → NET TOTAL` — charge hamesha discount ke **baad** |
| **Partial delivery slip / Payment receipt** | "Bill Total" ke neeche "↳ includes Delivery Charges +Rs.…" |
| **Portal (customer)** | Order card par "Delivery Charges" ki alag line + PDF invoice mein bhi wahi line |
| **Orders → Edit** | Charge ki field; total = (subtotal − discount) + charge, live preview ke sath |
| **Settings** | 🚚 Delivery Charges card: field dikhana/hide karna, default amount, max limit, invoice par label |

### 11.3 Formula (yaad rakhein)
```
total = (subtotal − manualDiscount − loyaltyDiscount) + tax + deliveryCharge
```
- `deliveryCharge` **discount base mein shamil NAHI** hai — 10% discount lagane par bhi charge apni poori value ka rehta hai.
- Discount agar bill se bara bhi ho jaye (subtotal 0 ban jaye) tab bhi charge poora wasool hota hai.
- Charge ko `deliveryChargeMin / deliveryChargeMax` (default 0–5000) ke darmiyan clamp kiya jata hai; galat value daalne par bhi software crash nahi karta.
- Purane orders (jin mein charge nahi) bilkul pehle ki tarah kaam karte hain — charge 0 maana jata hai.

### 11.4 Test (verified)
`tdelcharge.js` — 20 checks green: subtotal 2000 par 10% discount + Rs. 300 charge →
discount sirf items par (Rs. 200), total **2,100** (2,070 nahi), fixed discount 500 par
1,800, 100%+ discount par bhi charge 300 bachta hai, max limit clamp, cart mein charge
field discount ke **baad** render hota hai, booking form ka live total.

`tdcprint.js` — invoice/office copy par charge line discount ke baad, NET TOTAL mein shamil.

Preview sheets: `preview/dc-1-cart.pdf`, `dc-2-booking.pdf`, `dc-3-invoice.pdf`, `dc-4-office.pdf`.

### 11.5 Cashier ke liye 3 line ka tareeqa
1. Items add karein → discount lagayein (agar dena ho).
2. "Pickup & Delivery Charges" mein jo charges lene hain likh dein (ya `Counter Pick (0)` daba dein).
3. Summary mein "Amount after discount" aur "TOTAL" alag alag nazar aayenge — bill par bhi isi tarah print hoga.

---

## 12. Naya Status: "Press" (Ironing) — WhatsApp + Portal dono update

### 12.1 Client ki requirement
> "Jab order status change karte hain us mein **Press** ka option bhi add kia jai.
> Taa ke jab order details update karein Press ki, toh client ke pass WhatsApp par
> message chala jai ke haan kapre press ho gai hain. Aur portal par bhi status
> saath saath update ho jai."

### 12.2 Ab workflow yeh hai
```
Pending  →  Washing  →  🧺 PRESS (Ironing)  →  Ready  →  Delivered
```
**Press** ka matlab: kapre dhul chuke hain, ab istri (press) ho rahi hai. Ye Ready se pehle ka step hai.

### 12.3 Kahan kya mila
| Jagah | Kya hua |
|---|---|
| **Orders → 🔄 Update Status** | Dropdown mein naya option **🧺 Press (Ironing)** — Washing ke bilkul baad |
| **Press select karne par** | Ek amber hint: "Press = kapre dhul chuke, istri ho rahi hai…" |
| **Save karte hi** | Status save + **WhatsApp message ka popup** khul jata hai (message edit kar ke bhej sakte hain) |
| **WhatsApp message** | *"Hello {name}, good news! Your clothes have been washed and are now being pressed (ironed) 🧺 …"* — invoice number, pcs aur delivery date ke sath |
| **Customer Portal** | Timeline mein **PRESS** step (Booked → Washing → Press → Ready → Delivered), status line: *"Aapke kapre dhul gaye hain, ab press (istri) ho rahe hain."* |
| **Task Board** | Naya **🧺 TO PRESS** column — jin orders par press hona hai woh wahin, aur ek click mein `✅ Ready` |
| **Orders list / Customers / Ledger / Dashboard** | Badge "Press" likhta hai (pehle "ironing" raw dikhta) |
| **POS booking** | "Initial Order Status" mein Press bhi chun sakte hain (wash+press job ke liye) |
| **Washing count** (dashboard, live screen, task board) | Press bhi "kaam baqi" mein count hota hai — koi order chhoota nahi |

### 12.4 Zaroori baat (jo client ne khaas kaha)
Agar shop ne "Don't ask again for status changes today" tick kiya hua hai (baqi statuses ke liye WhatsApp popup band),
to **Press par phir bhi WhatsApp popup aayega** — kyunke client har haal mein press ka update chahta hai.
Ye behaviour `maybePromptWhatsAppOnStatus()` mein fix kiya gaya hai (sirf `ironing` exempt hai).

### 12.5 Purane orders par kya asar?
Kuch nahi. Jin orders ka status pehle se Ready/Delivered hai, unka data waisa hi rahega;
portal timeline un par Press step ko "done" (✓) dikha deti hai, is liye flow toota hua nazar nahi aata.

### 12.6 Test (verified)
- `tpress.js` — 20 checks green: Press option dropdown mein, save par status `ironing`, WhatsApp popup khulta hai,
  message text sahi, "don't ask again" ke bawajood Press prompt aata hai, baqi statuses mute rehte hain,
  portal strings + Task Board column mojood, purane orders untouched.
- `tpressportal.js` — portal ke STEPS/message + teen zabanon (EN/UR/Roman) ke labels verified.
- Visual: `preview/press-flow.pdf` (status dialog + portal timeline).

---

## 13. Discount / number boxes — ab seedha type hota hai (1 click)

### 13.1 Client ki shikayat
> "Jab discount par click kar ke amount daalte hain, proper value ek hi baar mein enter nahi hoti.
> Jaise 50% discount dena hai to pehle **5** enter hota hai… phir side se value increase karein ya
> 5 par click kar ke dobara 0 enter karein. Ise aasan bana dein."

### 13.2 Asli wajah (root cause)
POS cart ka summary har keystroke par **poora HTML dobara bana raha tha** (`innerHTML = …`).
Is se discount ka input box har baar naya ban jata tha — pehla digit likhte hi box "mar" jata tha,
focus chala jata tha, aur doosra digit kisi aur jagah chala jata tha. Isi liye 50% ke liye
"5" likh kar box dobara click karna parta tha.

### 13.3 Ab kya hua
| Fix | Tafseel |
|---|---|
| **Summary dobara nahi banti** | Ab sirf numbers (total, discount, charge) update hote hain — input box wahi rehta hai, focus nahi jata |
| **Click par poora value select** | Discount / Delivery Charges / Amount Received box par click karein → purani value select ho jati hai → seedha `50` likhein, purani khud replace |
| **Quick chips** | Discount mode ke mutabiq ek tap: `5% 10% 15% 20% 25% 50% 100%` (ya Fixed mein `50 100 200 500 1000`) + `Clear` |
| **Numeric keypad** | Mobile par seedha number pad khulta hai (`inputmode="numeric"`) |
| **Arrow keys / Enter** | ↑ ↓ se 1-1 barhta/ghatta hai, Enter se bahar |
| **Percent limit** | Percent mode mein 100 se zyada likhne par khud 100 par ruk jata hai |
| **Yahi sahulat doosri jagah bhi** | POS booking form ka Delivery Charges + Loyalty % , Payment ka "Amount Received", aur **Orders → Edit Invoice** (discount %, delivery charges, paid, item price/qty) |
| **Discount summary line** | Ab alag line par: `Discount − Rs. 2,500` (pehle chhoti si text thi) |

### 13.4 Cashier ke liye 3 tareeqe (jo bhi aasan lage)
1. **Type:** Discount box par click → `50` likhein → bas.
2. **Chip:** `50%` chip par ek click.
3. **Keyboard:** ↑ / ↓ se adjust karein.

### 13.5 Test (verified)
- `tdisc.js` — 8 checks: pehle keystroke ke baad input ka **wahi DOM node** rehta hai aur focus bhi,
  `5` phir `0` likhne par value **50** banti hai (pehle "5" par atak jati thi), chips mojood,
  50% par 5000 → 2500 sahi, click par value select hoti hai.
- `tdisc2.js` — Orders → Edit Invoice mein bhi 50% seedha type hota hai, 150 likhne par 100 par clamp, save par discount 2500 store.
- Delivery-charge aur Press ke tamaam purane tests bhi dobara pass (koi regression nahi).
- Visual: `preview/discount-easy.pdf`.

---

## 14. Status change se payment khud nahi lagti (Receive Additional Payment fix)

### 14.1 Client ki shikayat
> "Jab order ka status change karta hoon — jaise Washing ya Ready to Deliver — to
> **(Receive Additional Payment)** wali jagah par amount likhi aa jati hai jo abhi aani nahi chahiye.
> Jaldi jaldi mein woh amount save ho jati hai. Fix karein ke wahaan amount na aaye,
> kyunke abhi client ki taraf se payment hui hi nahi hoti."

### 14.2 Asli wajah
Status change dialog ka payment box **`value="${o.due}"`** — yani order ka poora baqi amount
pehle se bhara hua aa raha tha. Jo bhi cashier sirf status badalne ke liye Save dabata,
woh amount bhi sath hi "wasool" ho jati thi (Paid ban jati thi, Due 0). Test se confirm:
sirf "Washing" select kar ke Save dabane par ek Rs. 2,000 payment khud lag gayi thi.

### 14.3 Ab kya hua
| Fix | Tafseel |
|---|---|
| **Amount box khali** | Status dialog ka "Receive Additional Payment" ab **khali** hota hai — likhna optional hai |
| **Kuch Nahi (0)** | Ek click ka button — jab paisa nahi mila |
| **Poora Rs. X** | Jab customer poora due de de (pehle jaisa aasan) |
| **Warning line** | ⚠️ "Status badalne se payment khud nahi lagti. Khali chhod dein to Due waise hi rahega." |
| **Save par confirm** | Agar koi amount likha ho to Save se pehle poochta hai: "Rs. X wasool hua hai? Cancel karein agar paisa nahi mila." |
| **Ready/Delivered reminder** | Due baqi ho aur status Ready/Delivered ho to ek dafa yaad dilata hai ke Rs. X abhi due hai (rokta nahi) |
| **Payment History** | Order ke andar chhoti list: kab, kis method se, kitna — taake koi confusion na rahe |
| **Orders list** | Jis order par ek rupya bhi nahi mila, us par saaf **UNPAID** badge (pehle "Due Rs. 2,000" bhi galat jagah lagta tha) |
| **Status update ka audit** | Log mein likha jata hai: `INV-007: washing → ready (+Rs. 500 received)` jin mein paisa hua |

### 14.4 POS payment step bhi (wahi ghalti ho sakti thi)
Naye order mein **Advance** aur **Partial** tab kholne par "Amount Received Now" pehle se bhar jata tha
(200 / half) — jaldi mein save ho sakta tha. Ab:
- **Advance / Partial** → box **khali** (cashier khud likhe)
- **Pay Now (Full)** → poora amount (ye tab cashier ne khud chuna hai)
- **Credit** → 0, aur neeche saaf likha: *"Koi payment nahi mili — poora Rs. X delivery par (Credit)"*

### 14.5 Test (verified)
- `tpay.js` — 12 checks: status dialog ka box khali; "Washing" save par Paid 0 / Due 2000 / koi payment record nahi;
  "Ready" par bhi same; amount likhne par sahi save (500 → paid 500, due 1500); Receive Payment dialog khali box se save nahi karta.
- `tpospay.js` — 8 checks: Advance/Partial khali, Credit 0 + clear message, typing se due recalculate, Full tab poora amount.
- Purane suites (discount, delivery charge, invoice, Press) dobara pass.
- Visual: `preview/payment-fix.pdf`.


---

## 15. Cloud Sync (Multi-Device) — Firebase configure ho gaya

### 15.1 Config (software ke andar save)
`assets/js/firebase-defaults.js` mein maalik ka Firebase project mojood hai:

| Field | Value |
|---|---|
| Project | `maundrylaundrypos` |
| App ID | `1:194444859124:web:d01c1fa1038e896fd9f0a1` |
| Shop ID (data ka naam) | `modern-laundry-main` |

Ye sirf **public web config** hai (Firebase apiKey public hota hai) — asal hifazat **Firestore Rules** se hoti hai.

### 15.2 Client ko karna kya hai (bas 2 kaam)
1. **Firebase Console → Firestore Database → Rules** kholain aur `FIREBASE-RULES.txt` ka content paste kar ke **Publish** karein
   (ye zaroori hai — warna device connect ho kar data read/write nahi kar sakega; `/tables/{tableId}` path bhi included hai).
2. **POS → Settings → Cloud Sync (Multi-Device) → "☁️ Cloud Sync ON karein"** — bas ek click. Page khud reload hoga.

**Har naye device (mobile / PC / tablet) par bhi wahi ek button** — koi config type karne ki zaroorat nahi.
Agar button na dikhe (sync pehle se ON) to Settings → Cloud Sync → *Merge Now* / *Force Push* / *Force Pull* mojood hain.

### 15.3 Andar kya theek kiya
| Issue | Fix |
|---|---|
| Config har device par manually paste karna parta tha | Bundled defaults + **1-click ON** (Settings card + auto-connect on first run) |
| Settings mein Cloud Sync card **do dafa** aata tha (duplicate) | Ek card reh gaya, us par live ✅ ON / ⏸️ OFF badge |
| "Enable" button ka order ghalat tha — pehle `push()` chalta tha jab sync abhi OFF hota, is liye data cloud par jata hi nahi tha | Ab: `enabled = true` → **push** → pull/merge → listen |
| Portal ki config khaali thi (customer portal cloud se data nahi padh sakta tha) | Portal mein wahi project + shop id hard-wired |
| Portal cloud se aaya data **replace** kar deta tha (puraani copy naya data uda sakti thi) | Ab **merge** — jo record jis device par aakhri baar badla wohi jeetta, delete bhi respect hota hai |
| Cloud band hone par sirf "Needs attention" popup aata tha | Popup/again ka button ab direct **"☁️ Cloud Sync ON karein"** |

### 15.4 Sync kaise chalta hai (short)
- Har table (orders, customers, products, settings…) alag doc mein — 800KB se bara ho to **chunks** mein toot kar jata hai (unlimited data).
- Har save ke 1.5 second baad auto push; doosre device par Firestore snapshot se foran pull + merge.
- Merge rule: `updatedAt` naya wala jeetta hai (kabhi bhi doosre device ka purana data naye ko overwrite nahi karta).
- Har record par `deviceId` / `deviceLabel` / `updatedBy` — pata chalta hai kis device ne badla.

### 15.5 Test (verified)
`tcloud.js` — 20 checks green: config bina typing ke milti hai, shop id auto, manual config override karta hai,
Settings par 1-click button + duplicate card khatam, portal same project/shop use karta hai, portal merge karta hai
(replace nahi), merge mein naya record jeetta hai, local-only record bachta hai, aur cloud par delete kiya record
dobara zinda nahi hota.


---

## 15A. "Configure Cloud Sync (IT Admin)" button kaam nahi kar raha tha — FIX

### Kya masla tha
Settings mein Cloud Sync ka card **do buttons mein se sirf ek** dikhata tha:
jab software ke andar Firebase config mojood ho aur sync OFF ho, to purana
"🔄 Configure Cloud Sync (IT Admin)" button **gayab** ho jata tha aur sirf ek
naya quick button reh jata tha. Woh quick button sidha connect karne lagta tha —
koi window khulti hi nahi thi, aur connection fail hone par kuch nazar nahi aata tha.
(Client ke yahan bilkul yahi hua: button dabaya, kuch nahi hua.)

### Ab
| Button | Kya karta hai |
|---|---|
| **⚙️ Cloud Sync Settings kholein** | Hamesha mojood — manager window kholta hai (config, shop id, status, buttons) |
| **☁️ Cloud Sync ON karein (1 click)** | Manager kholta hai aur khud connect shuru karta hai (progress andar nazar aati hai) |
| **🔒 Advanced (IT Admin password)** | Merge / Force Push / Force Pull / Pause — sirf password ke baad |
| **🔌 Connection test karein** | Firebase se test: "cloud par data mojood hai (X KB)" ya "permission denied → Rules publish karein" |

- Password prompt ab **sirf advanced (khatarnaak) kaamon** par — connect karne ke liye nahi.
- Manager ke andar bhi ab **hamesha** ek button mojood hai: sync OFF ho to "ON karein", ON ho to Merge/Push/Pull/Pause.
- Sync ON hone par toast bhi aata hai: *"✅ Cloud Sync ON — data cloud par mehfooz"*.

### Test (verified)
`tcloudbtn3.js` — Firebase mock ke sath poora flow green: Settings ka button → manager khulta hai →
"ON karein" → 29 tables push + main doc + real-time listener + chunked format + user ko message.


---

## 15B. "Failed to get document because the client is offline" — matlab aur hal

Ye error Firebase ki taraf se aata hai jab **browser Firestore tak pohnch hi nahi pa raha**.
Software ka bug nahi — connection/rules ka masla hai. Ab software khud wajah bata deta hai.

### Tarteeb se check karein (99% cases inhi mein se ek hote hain)

| # | Check | Kaise |
|---|---|---|
| 1 | **Internet chal raha hai?** | Koi doosri website kholain. Offline ho to Wi-Fi/mobile data on karein |
| 2 | **Firestore Database bana hua hai?** | Firebase Console → **Build → Firestore Database** → agar "Create database" likha hai to **pehle usay banayein** (location: `asia-south1` ya koi bhi) |
| 3 | **Rules publish hain?** | Firestore → **Rules** tab → `FIREBASE-RULES.txt` ka poora content paste → **Publish** |
| 4 | **Firewall / antivirus / VPN** | Office ya school network `firestore.googleapis.com` + `*.googleapis.com` block kar deta hai. Mobile hotspot se test karein — agar wahan chal jaye to masla network ka hai |
| 5 | **Ad-blocker / Brave shields** | Band kar ke dobara "Connection test karein" |
| 6 | **Project ID sahi hai?** | Config mein `projectId: maundrylaundrypos` hona chahiye |

### Software mein kya behtar hua
- `init()` ab **8 second** tak connection ka intezaar karta hai; na bane to saaf error deta hai (pehle "client is offline" raw message aata tha).
- Error ki wajah ke mutabiq **seedhi hidayat** milti hai: *offline → internet/firewall*, *permission → rules publish*, *api-key → config dobara copy*.
- **Connection test** button ab poori tafseel dikhata hai aur "Merge Now / Force Pull" ka rasta bhi batata hai.
- Connect fail ho to sync **OFF hi rehta hai** — adhoora connection banta hi nahi (data safe).
- Sync ON hone par hi "Never synced" jaisi purani state badalti hai; jaldi mein ghalti se "connected" ka dhoka nahi milta.

### Test (verified)
`tcloudoffline.js` — 8 checks green: offline Firestore par init 8s mein saaf error deta hai, quick-connect `false` return karta hai
aur sync OFF rehta hai, manager dobara khulta hai, aur test button wajah + hal likhta hai.


---

## 15C. "Line 1: Parse error" — Firestore rules Realtime Database mein paste ho gaye

### Ghalti
Firebase Console mein **do alag databases** hote hain, rules dono ke **alag format** mein hote hain:

| Console menu | Rules format |
|---|---|
| **Firestore Database** | `rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { ... } }` → `FIREBASE-RULES.txt` |
| **Realtime Database** | JSON → `{ "rules": { "shops": { "$shopId": { ".read": true, ".write": true } } } }` → `FIREBASE-RULES-REALTIME.txt` |

Screenshot mein **Realtime Database → Rules** khula tha aur wahan Firestore wale rules paste hue the —
is liye `Line 1: Parse error` aaya.

### Ab software dono support karta hai
1. **Firestore** (default, chhota-chhota chunked storage) — agar bana ho.
2. Agar Firestore nahi bana / jawab nahi de raha → software **khud Realtime Database** par switch kar jata hai
   (SDK lazily load hota hai, `shops/<shopId>` mein data + version + deviceId save hota hai, real-time listen bhi chalta hai).
   Manager mein backend bhi likha aata hai: *"🗄️ Backend: Realtime Database"*.

### Client ke liye do raste
- **A (behtar):** **Build → Firestore Database → Create database**, phir us ke Rules tab mein `FIREBASE-RULES.txt` paste → Publish.
- **B:** Realtime Database hi use karna ho to us ke Rules tab mein `FIREBASE-RULES-REALTIME.txt` (JSON) paste → Publish. Software khud usi par chal jayega.

### Saath hi 2 aur bug fix
- Quick-connect mein `push()` ab **sirf connect ke baad** chalta hai (pehle sync OFF hote hue push skip ho jata tha → cloud khali reh jata tha). Agar push fail ho to sync **OFF** hi rehta hai (jhoota "connected" nahi).
- Realtime Database SDK load par **5 second timeout** — UI atakti nahi.

### Test (verified)
- `trtdb.js` — 11 checks: Firestore offline hone par RTDB fallback, data `shops/modern-laundry-main` par save,
  doosre device ka record merge, manager mein backend ka naam.
- `tcloudoffline.js` — 8 checks: dono backend fail hon to saaf message + sync OFF + retry button.
- `tcloud.js`, `tcloudbtn3.js` bhi green (Firestore path intact).


---

## 15D. Option B — sirf Realtime Database par chalna (client ka faisla)

Client ne Realtime Database rakha hai. Ab software ka poora sync dono backends par chalta hai:

| Cheez | Firestore | Realtime Database |
|---|---|---|
| POS push/pull/merge | ✅ chunked docs | ✅ `shops/<shopId>` (JSON + version + deviceId) |
| Real-time listener | ✅ onSnapshot | ✅ `ref().on('value')` |
| Portal (customer) | ✅ chunked docs | ✅ `shops/<shopId>` se parhta hai |
| Rules file | `FIREBASE-RULES.txt` | `FIREBASE-RULES-REALTIME.txt` (JSON) |
| Setup guide | `CLOUD-SETUP-STEPS.md` | `REALTIME-DB-SETUP.md` |

### Kaam ka tareeqa
1. `CLOUD.init()` pehle Firestore probe karta hai. Realtime Database pehle chala ho (ya `mrlCloudBackend=rtdb`
   saved ho) to seedha RTDB try hota hai — warna Firestore probe (8s) ke baad RTDB fallback.
2. Backend localStorage mein yaad rehta hai → agli dafa seedha usi par connect hota hai (tez).
3. Manager/status mein backend likha aata hai: **🗄️ Backend: Realtime Database**.
4. Portal: Firestore par 6 second timeout; na chale to RTDB se parh leta hai (customer ko farq nahi parta).

### Is round ke fixes
- `portal.html`: `DB.save` guard (agar DB script masla kare to poora portal block na ho) + `window.PORTAL_CLOUD` debug hook.
- Quick-connect ka `push()` sirf **connect ke baad**, push fail → sync **OFF** (jhoota connected nahi).
- RTDB SDK load par 5s timeout.

### Test (verified)
`trtdb.js` 11 ✓ · `tportalrtdb.js` 6 ✓ · `tcloudoffline.js` 8 ✓ · `tcloud.js` 20 ✓ · `tcloudbtn3.js` 12 ✓ · baqi
(tpay/tpospay/tdisc/tdisc2/tdelcharge/tdcprint/tpress/tpressportal) bhi green.


---

## 15E. "Failed to get document because the client is offline" — ab nahi aayega (RTDB-first)

### Wajah
Project mein **Realtime Database** hai, Firestore nahi. Software pehle Firestore probe karta tha,
8 second intezaar ke baad fail hota tha, aur wohi raw message screen par aa jata tha — halanke sync
RTDB par chal sakta tha.

### Ab
- Config mein `databaseURL` shamil hai → `https://maundrylaundrypos-default-rtdb.firebaseio.com`
- `CLOUD.init()` **pehle Realtime Database** try karta hai (`.info/connected`), **1 second** ke andar connect.
- Firestore instance ab **lazily** banta hai (jab zaroorat ho) — bekaar ke "offline" attempt nahi.
- Firestore probe sirf tab jab RTDB na mile. RTDB probe ek page-load mein dobara nahi dohraya jata (5s bachta hai).
- Kamyabi par backend yaad rehta hai (`mrlCloudBackend=rtdb`) → agli dafa seedha RTDB.
- Fail hone par wajah backend ke hisab se: *permission* → rules JSON publish, *not found* → Realtime Database create karein, warna internet/firewall.

### Test (verified)
`tcloudprobe.js` 8 ✓ — `databaseURL` pick hota hai, RTDB **pehle** probe hoti hai (Firestore se pehle),
3 second se kam mein connect, payload `shops/modern-laundry-main` par, aur user ko raw "client is offline" nahi milta.
`tcloud.js` 20 ✓ · `tcloudbtn3.js` 12 ✓ · `trtdb.js` 11 ✓ · `tportalrtdb.js` 6 ✓ · `tcloudoffline.js` 8 ✓.


---

## 15F. Project audit (service-account key se, read-only) — asli wajah confirm

`maundrylaundrypos` project:

| Cheez | Nateeja |
|---|---|
| **Firestore database** | ❌ **bana hi nahi** — Cloud Firestore API disabled (`firestore.googleapis.com` → 403) |
| **Realtime Database** | ✅ ACTIVE — `https://maundrylaundrypos-default-rtdb.asia-southeast1.firebasedatabase.app` (asia-southeast1) |
| **RTDB Rules** | ✅ pehle se sahi: `shops/$shopId → .read: true, .write: true` |
| **RTDB data** | khali (sync pehli dafa chalna baqi hai) |

**Natija:** jo error aata tha (`Failed to get document because the client is offline`) woh **Firestore** ka tha jo
project mein mojood hi nahi. Ab software RTDB-first hai, aur galat URL bhi bardasht karta hai.

### Is round ke fixes
- `databaseURL` config mein sahi regional URL: `...asia-southeast1.firebasedatabase.app`
  (pehle `.firebaseio.com` tha — asia-southeast1 instance ke liye ghalat).
- `getDatabaseURLCandidates()` — saved URL → config URL → regional → US → legacy; jo chale wohi use hota hai, aur
  localStorage (`mrlCloudDatabaseURL`) mein yaad rehta hai. Har URL ke liye alag **named Firebase app** (SDK pehli
  databaseURL par atakta nahi).
- `portal.html` bhi wohi URL list try karta hai (customer ko farq nahi parta).
- `_rtdbUrl` state + console log: `[CloudSync] Realtime Database connected: <url>`.
- `_rtdbSkip` — ek page-load mein RTDB timeout dobara try nahi hota (5s bachta hai).

### Test (verified)
`tcloudurl.js` 9 ✓ (galat URL config, sahi regional instance par connect, URL yaad) ·
`tcloudprobe.js` 8 ✓ · `trtdb.js` 11 ✓ · `tportalrtdb.js` 6 ✓ · `tcloud.js` 20 ✓ · `tcloudbtn3.js` 12 ✓ ·
`tcloudoffline.js` 8 ✓ · baqi 8 suites green.

### 🔐 Security note (service account key)
Jo file bheji gayi (`...-adminsdk-...json`) woh **admin key** hai — ise kisi ko na dein, na website/email/WhatsApp par
rakhein. Agar kahin aur share hui ho to Firebase Console → Project settings → Service accounts → **Delete/rotate key**.
Software ko is ki zaroorat **nahi** — browser sirf public web config use karta hai.


---

## 15G. Live Dashboard (live.html) — "Missing or insufficient permissions"

### Wajah (do masle mile)
1. `live.html` mein **Firebase config aur Shop ID khali** the (`HARDCODED_* = ''`) — hosted site (vercel) par
   browser ke localStorage se kuch nahi milta, is liye page ne project hi nahi khoja.
2. Firestore ke rules `allow read, write: if false` hain → Firestore se parhna "Missing or insufficient permissions"
   deta hai (aur agar POS ne RTDB par sync kiya ho to Firestore mein data hi nahi).

### Fix
- `live.html` mein wohi public config + `Shop ID = modern-laundry-main` hard-wire kar diya (jaise `portal.html` mein hai).
  → hosted dashboard ab browser ke localStorage par depend nahi.
- `fetchCloudData()` ab **do raste** aazmata hai: pehle Firestore (7s timeout), na chale to
  **Realtime Database** (mumkin URLs: regional → US → legacy) se orders/expenses/settings parh leta hai.
- Purana bug: `unlock()` `startDashboard()` ko `let _refreshTimer` se pehle call karta tha →
  "Cannot access '_refreshTimer' before initialization". Ab `setTimeout(startDashboard, 0)`.
- `_rdbUrl` TDZ bug bhi theek (state `window.__mrlRdbUrl` par).

### Test (verified)
`tlive.js` 7 ✓ — config hard-wired, Firestore permission-denied hone par RTDB se orders load, dashboard render
(no "Could not load data"), PIN gate ke baad auto-start.

### Client ke liye
Live dashboard URL (`.../live.html`) par 30 second auto-refresh chalta rahega. Data wahan tab aayega jab
POS ne ek dafa **Cloud Sync ON** kiya ho (cloud abhi khali hai).


---

## 15H. POS par "Realtime Database se connection nahi bana" magar cloud-check.html Connected — REST fallback

### Masla
`cloud-check.html` (browser) connect ho raha tha, lekin POS ke andar Firebase **SDK** connect nahi ho raha tha —
matlab masla network/project ka nahi, SDK ke load/init ka tha. Client ke liye dono messages ulti lagti hain.

### Fix: `rest` backend
`cloudsync.js` mein teesra backend add kiya:
1. **Firestore** (agar chale)
2. **Realtime Database (SDK)** — probe timeout 6s → **10s**
3. **Realtime Database (REST)** — SDK bilkul na chale to seedha HTTPS se:
   - read: `GET <dbUrl>/shops/<shopId>.json`
   - write: `PUT <dbUrl>/shops/<shopId>.json`
   - polling har **20 second** (push/pull/merge wahi merge logic)
   - manager/status mein: **🗄️ Backend: Realtime Database (REST)** + URL
   - `Connection test` bhi REST mode samajhta hai

Is ka faida: agar user ke browser mein gstatic/SDK block ho, sync phir bhi chalega (koi SDK nahi chahiye).

### Test (verified)
`tcloudrest.js` 9 ✓ — SDK hamesha fail hone par bhi REST se connect, 125 products ka payload upload, doosre device
ka record merge, manager mein REST backend ka label.
Baqi suites: tcloud 20 ✓ · tcloudbtn3 12 ✓ · tcloudurl 9 ✓ · tcloudprobe 8 ✓ · tcloudrestore 9 ✓ · tcloudcheck 12 ✓ ·
tlive 7 ✓ · tportalrtdb 6 ✓ · trtdb 11 ✓ · tcloudoffline 8 ✓.


---

## 15I. Auto-Sync — naye system par login hote hi cloud khud ON

Client ki hidayat: "baar baar Settings mein ja kar button na dabana parey".

### Ab kya hota hai (bina koi click)
1. Software khulta hai (login screen / dashboard) → `cloudsync.js` ka auto-init chalta hai (2.5s baad).
2. `ensureCloudConnected()` — bundled config se khud config + Shop ID set, phir
   `init()` → `setEnabled(true)` → `push()` → `pullAndMerge()` → `listen()`.
3. Backend khud chuna jata hai: Firestore → RTDB (SDK) → **RTDB (REST)**. Jo mile, wohi.
4. Ek dafa toast: **"☁️ Cloud Sync ON — data cloud par mehfooz"**. Bas.
5. Network gir jaye / tab dobara saamne aaye → `online` + `visibilitychange` par **chup chaap reconnect** (30s throttle).

### Barsaati behtari
- `showCloudRecoveryPrompt()` ab koi khuli window (Settings → Cloud Sync) **band nahi karta** — pehle
  auto-connect fail hone par recovery popup khuli diagnosis ko replace kar deta tha.
- REST fallback `typeof fetch !== 'function'` guard (purane webview / jsdom jaisi jagah crash na ho).
- Settings card ki zubaan badli: *"login hote hi sync khud ON ho jata hai"* + (agar OFF ho to)
  *"Abhi connect karein (agar khud ON na hua ho)"*.

### Manual path khatam nahi hua
Risk ya debugging ke liye `⚙️ Cloud Sync Settings kholein` aur `🔒 Advanced` (password) waise hi hain.

### Test (verified)
`tcloudauto.js` 11 ✓ — naye device par sync OFF se **khud ON**, backend active, data push, single toast,
doosre device ka record merge, network `online` par reconnect. REST/offline/url/restore/doctor/live/portal bhi green.


---

## 15J. 🔴 DATA LOSS BUG — invoice bane magar cloud par nahi pohnche (FIXED)

Client ki report: "kal raat 3–4 invoice generate kiye" magar cloud par `orders: 0`.

### Root cause (reproduce kiya, `tinvocies`-style test se confirm)
`ensureCloudConnected()` ka catch **har failure par `setEnabled(false)`** kar deta tha — chahe connect
ho chuka ho aur sirf `push` ya `listen` fail hui ho. Us ke baad `DB.save()` ka push-hook is shart par
ruk jata tha:
```js
if (!CLOUD.isEnabled() || !CLOUD.isReady()) return;   // ← yahan silently return
```
Natija: **sync OFF, koi error nahi, aur har naya invoice sirf local reh jata**.

Doosra masla: connect hone se pehle ka koi bhi save **"dirty" mark hi nahi hota tha**, is liye connect ke
baad bhi woh push nahi hota tha.

### Fix (4 tabdeeliyan)
1. **Stage-aware enable** — `init` fail ho to hi OFF; `push`/`merge`/`listen` fail ho to sync **ON** rehta hai
   aur 30s retry timer lag jata hai.
2. **Dirty tracking** — `DB.save()` har dafa `_dirty = true` + `_dirtyAt`; agar config mojood hai magar sync OFF
   hai to `ensureCloudConnected()` khud chal jata hai (data chhupta nahi).
3. **Safety net** — har 30 second: agar `_dirty` hai to push retry (silent).
4. **`pagehide` beacon** — tab band/reload hone se pehle bacha hua data `fetch(..., {keepalive:true})` se bhej diya jata hai.
   Saath hi SDK `appendChild` par `document.head || body` guard.

### Test (verified)
`tinvoices.js` 8 ✓ — (a) 3 invoice → teenon cloud par, (b) pehli push fail hone par bhi invoice pohnchta hai aur
sync ON rehta hai, (c) transient failure ke baad agla save turant retry karta hai.
Baqi 15 suites green (`tcloud*`, `tlive`, `tportalrtdb`, `trtdb`, payment/press/discount...).

### Client ke liye zaroori hidayat
Jo 3–4 invoice us raat bane the woh **sirf us device ke local storage** mein honge (cloud par kabhi nahi gaye).
Naya build usi device par kholne par woh khud upload ho jayenge (dirty + auto-connect). Agar woh device
badal gaya ho to purana device kholna hoga; warna woh invoices dobara banane parenge.


---

## 15K. Print fix — thermal receipt right side se kat raha tha / amount adhoora

Client ka screenshot: "OFFICE COPY" slip mein amounts (`Rs. 30`) kinare se kat rahe the, content centre mein nahi tha.

### Root cause (WeasyPrint se box-by-box nap kar confirm kiya)
1. Invoice ki `<table>` ki **columns ki width fix nahi** thi → lambi value (date / customer name / phone)
   table ko paper se **bahar** khinch leti thi (measured: `Booking Date` row 69mm se zyada).
2. Amount cells par `white-space: nowrap` tha → right column squeeze ho kar paper ke bahar nikal jata tha.
3. `.invoice-page` ka fixed `max-width: 360px` + `@page margin: 6mm` + body padding — teeno mil kar
   printable area tang kar dete the (Windows driver 80mm roll par aksar sirf **72mm** deta hai).

### Fix (`assets/js/utils.js` print document)
- `table-layout: fixed` + columns pinned: pehli **55%**, aakhri (amount) **45%**.
- Amount cells `white-space: normal` + `overflow-wrap: anywhere` (lambi value next line par, paper ke andar).
- `@page { size: <printableWidth>mm auto; margin: 0 }` + `body { width: printable; padding: marginMm }` (dono taraf barabar).
- `.invoice-page` ab `max-width:100%` (fixed 360px nahi) — invoice.js mein bhi.
- Naya setting: **`invoiceRawPaperMm`** (default 80mm roll → **72**, 58mm → 52) —
  Settings → 🖨️ Thermal Print Setup mein **"Printable width"** field + **Save & auto-fit** button.

### Verified
Box-level measurement (WeasyPrint): 72mm page par **0 overflow boxes** (pehle date/name rows 69mm+ thin).
`tprintfix.js` 13 ✓ · `tdcprint.js`, `tdelcharge.js`, `tpress.js`, `tpay.js` green.
Client-facing proof: `Modern Dry Cleaners - Print Fix (receipt).pdf` (before/after + 3 steps + tuning table).

### Client ko batana
Print dialog mein **Scale = Default (100%)**, **Margins = None/Minimum**, paper = **80mm Roll** —
yeh teen cheezein browser ki taraf se hain, code unhe control nahi kar sakta.


---

## 15L. Chrome print preview "about:blank" par atak jata hai (Print button dead)

Client ka screenshot: print dialog khula, Destination = *BlackCopper 80mm Serial*, magar
preview blank, "More settings" kuch nahi, Print button disabled.

### Wajah
`printElement()` purane tareeqe se **popup window** kholta tha (`window.open('', '_blank')`)
aur us mein `document.write()` karta tha. Chrome/Edge is pattern par kabhi kabhi print preview
ko `about:blank` par freeze kar deta hai (popup blockers + document.write ki wajah se).
Yeh app ka bug nahi tha, magar client ke liye "printer kaam nahi kar raha" jaisa tha.

### Fix — iframe printing (popup ke bagair)
- `printElement()` ab ek **hidden, same-origin iframe** banata hai, us mein print document likhta hai,
  aur `iframe.contentWindow.print()` call karta hai → Chrome ka native print dialog, koi blank tab nahi.
- Images load hone ka intezaar (max 2.5s) phir print; iframe 60s baad khud remove.
- Agar kisi purane browser mein iframe print fail ho to **popup fallback** (try/catch) waise hi mojood.
- Poora print CSS (paper-edge safety, 55/45 columns, `@page size = printable width`) ab **ek hi jagah**
  maintain hota hai, taake dobara divergence na ho.

### Verified
`tprintiframe.js` 11 ✓ — `window.open` call **0**, `iframe.print()` **1**, slip content iframe mein,
55/45 columns + `@page size: 72mm` + amounts wrap-able.
`tprintfix.js` 13 ✓ · `tdcprint.js` / `tdelcharge.js` / `tpress.js` / `tcloudauto.js` / `tinvoices.js` green.

### Client ke liye
`Modern Dry Cleaners - Print Hang Fix (Chrome).txt` — atki hui print cancel karne ka tareeqa,
Ctrl+Shift+R, aur Windows printer ki one-time settings (80mm roll → Printable width 72).


---

## 15M. Login block ho jaye to? — Vendor Recovery Code (offline)

**Client ka masla:** `admin` / `Admin@123` ghalat aata hai, magar `aibot` se login ho jata hai.

**Wajah (code test se sabit):** build ka seed password (`Admin@123`) sirf **pehli dafa** chalta hai.
Jab tak koi ek dafa us account se login ho jaye — ya password kisi ne badal diya ho — to
`MDC_VAULT` mein usi username ka naya one-way hash aa jata hai aur purana seed **retire** ho jata hai
(`vault.verify()` → PBKDF2 match na hone par `{ok:false}`). Yeh security feature hai, bug nahi.

**Naya hal — Vendor Recovery Code (`assets/js/recovery-code.js`)**
- Vendor (IT owner) apni **private key** (`VENDOR-RECOVERY-private.pem`, app ke bahar) se chhota code banata hai:
  `node vendor-recover.js admin 2026-12-15 <DEVICE_TAG>`
- App ke andar sirf **public key** hai → code banaya nahi ja sakta, sirf check hota hai.
- Code ke andar: `u` (username), `d` (device tag — sirf usi PC par chalta hai), `exp` (expiry).
- Kanewal checks: **ECDSA P-256 signature**, expiry, device match, **replay** (ek code sirf ek dafa).
- Verified hone par: temp password banta hai (`RC-XXXXXXXX`), woh vault mein set hota hai,
  aur login ke foran baad app **naya password set karne ko majboor** karta hai (`mdcForcePwdChange`).
- Sab kuch **offline** — internet / Firebase / Master Recovery Code ki zaroorat nahi.

**Client ke steps:** login screen → *Forgot Password?* → **Vendor Recovery Code** →
woh screen apna **Device tag** dikhati hai → tag IT owner ko bhejein → code paste → temp password se login → naya password.

**Login error ab wazeh hai:** username hi mojood nahi ho to "username is system mein nahi hai",
aur password ghalat ho to "password ghalat hai — Forgot Password → Vendor Recovery Code".

**Naya permission:** `users` (👥 Users & Roles) — owner/cashier ko bina admin banaye
cashier passwords reset karne ki ijazat di ja sakti hai.

**Tests:** `test_recovery.mjs` (root) 13 ✓ — valid code accepted, wrong user, expiry, doosra PC,
tampered payload, replay, device-agnostic emergency code, temp-password format.


### 15M-1. IT Admin password: username nahi hota — recovery se reset

**Client ka sawal:** "user name for itadmin to login and password?"

**Jawab:** `ITAdmin@123` koi LOGIN nahi hai. Yeh ek **taala** hai jo andar login hone ke baad
maanga jata hai (Settings Save, Cloud Sync Advanced, Google Drive, Subscription, Logo).
Iska **koi username nahi**. Pos login = `admin` / (pehli dafa `Admin@123`).

**Naya:** Vendor Recovery Code ab `itadmin` slot ko bhi reset kar sakta hai —
Username field mein **`itadmin`** likh kar code lagayein → temp password milta hai →
Settings → 🔐 Password & Credential Security → Change IT Admin Password mein daal kar naya set karein.
Data, orders, users — sab safe rehte hain; sirf yeh taala badalta hai.


---

## 15N. Dashboard Privacy Mode (👁️) — client ki request

**Client:** "This Month ki poori details (sales, received, net profit…) dikh rahi hain — blur/hidden ho
jayein taake kisi ko amount na dikhe. Wahaan eye icon ho; click karne par amount proper visible ho jaye."

**Fix (`assets/js/pages/dashboard.js`):**
- Naya helper `M(v)` — dashboard ke **17 money figure** isi se guzarte hain (This Month 3 cards,
  Money-by-Source 4 cards, Today's 6 cards, payments table, chart, drawings banner).
- Default: `.amt-hidden { filter: blur(6px) }` + `user-select:none` (copy bhi nahi hota) +
  `pointer-events:none`. Tooltip mein sirf "👁️ dabayein" — amount **nahi**.
- Header par pill button **👁️ Dikhayein / 🙈 Chhupayein** (`.priv-bar`), title ke sath.
- Choice `localStorage['mdcDashPriv'] = 'show'|'hide'` — **per device yaad**, default = hidden.
- `@media print` mein bhi blur — print/screenshot se leak nahi.
- Blur kiye amount se `data-amt` / `title` hata diye (F12 se bhi value na mile).
- **Orders ki ginti (248) visible** rehti hai — woh amount nahi, ginti hai.

**Tests:** `tpriv.js` 13 ✓ (static) · `tpriv2.js` 16 ✓ (real render: 16 blur elements,
click → `filter:none`, dobara click → blur, reload par choice yaad).

**Preview:** `preview-dashboard-privacy.html` (app folder ke andar, standalone demo — click karke dekh sakte hain).


---

## 15O. Client round — 7 requests (invoice improvements)

| # | Request | Status | Kahan |
|---|---|---|---|
| 1 | **Previous Remaining Balance** — invoice banate waqt purana baqi add ho, aur agli dafa system khud dikhaye (red) | ✅ | `pos.js` (`posState.prevBalance`, `customerOpenBalance()`, cart summary ka "Purana Baqi" box, booking form ka red banner, payment step ka breakup) |
| 2 | Contact number **mandatory na rahe** | ✅ | `pos.js` booking form (`Contact Number (optional)`; khali number par duplicate customer name se match hota hai) |
| 3 | Invoice ke baad **customer name / number edit** | ✅ | `orders.js` → invoice list ke customer cell par ✏️ (`openEditCustomerQuick`) — admin only, audit log |
| 4 | **Back-date invoice** (sirf admin) | ✅ | `pos.js` booking form → "🔙 Purani tareekh (backdate) — sirf Admin" (`bBackDate`), `createdAt` usi din ka |
| 5 | Invoice **PDF** WhatsApp par | ✅ | `assets/js/invoice-pdf.js` + local `assets/js/jspdf.umd.min.js`; invoice screen → **📄 PDF** → Share (phone: WhatsApp sheet, PC: download) |
| 6 | **Task Board** par customer naam + number | ✅ | `taskboard.js` (screen cards + printed task board; WhatsApp link bhi) |
| 7 | Orders list mein **Paid On** column | ✅ | `orders.js` (`lastPaymentDate()` — tareekh, waqt aur "kitne din pehle") |

### 1) Purana baqi — kaam kaise karta hai
- Har order par `due` = us invoice ka baqi. Customer ka **khula balance** = us ke tamam chalu orders ke `due` ka jama.
- Cart par **📋 Purana Baqi** box (staff register se amount likhta hai) → `total = currentBill + prevBalance`,
  `due = total − paid`. Discount sirf **current bill** par lagta hai, purane baqi par nahi.
- Customer chunte hi booking form par **red banner**: "Is customer ka PURANA BAQI Rs. X hai" + **➕ Add to this invoice**.
- Order par save hota hai: `currentBill`, `prevBalance`. Receipt/PDF/slip par "Purana Baqi" line.

### 2) Phone optional
Duplicate customer check: phone ho to phone se, warna naam se (case-insensitive).

### 3) Customer edit
Invoice list → customer cell ka ✏️ → Name / Phone / Address → Save. Duplicate number block, activity log entry.
(Invoice ki apni values customer record se aati hain, is liye purani invoice dobara print karne par naya naam aata hai.)

### 4) Backdate
Admin ko booking form mein date field (max = aaj). Khali = aaj. Payment step ka purana backdate field bhi barqarar hai.

### 5) Invoice PDF
- 80mm roll style, **1 page par 2 copies** (CUSTOMER COPY + ✂ CUT HERE + OFFICE COPY) — thermal roll par seedha print bhi ho sakta hai.
- Browser ka Web Share API: phone par PDF → WhatsApp chat; PC par download → attach.
- jsPDF **local** hai (356 KB, `assets/js/jspdf.umd.min.js`) — internet nahi chahiye, PWA offline chalta hai.
- `tpdf.js` 13 ✓ (PDF valid, 2 copy labels, invoice #, items, grand total, purana baqi, customer).

### 7) Paid On
`lastPaymentDate()` = sab se aakhri `paymentsLog` entry (warna `paidAt`/`createdAt` agar paid>0).
List mein: `12 Nov 2026` + `04:35 PM · 2 din pehle` — pata chalta hai payment kab mili.

### Tests
`tprevbal.js` 13 ✓ · `tpdf.js` 13 ✓ · baqi suites (tprintiframe, tprintfix, tpriv, tpriv2, tdcprint, tdelcharge, tpress, tcloudauto, tinvoices, test_recovery, tloginreset, titadmin) green.
Version: `?v=20261122.8`, sw `v50`.


---

## 15P. Shop timings + Terms & Conditions (client ne 24 Nov 2026 ko diye)

### Timings (client ke message ke mutabiq)
```
SHOP TIMINGS
Mon - Thu: 10:00 AM - 9:00 PM
Friday:   10:00 AM - 12:30 PM  |  2:00 PM - 9:00 PM (after Namaz)
Saturday: 10:00 AM - 9:00 PM
Sunday:   Closed
```
- `CLIENT_CONFIG.shopTimingText` (invoice / portal / PDF) aur
- `CLIENT_CONFIG.shopHours` (portal ka **Open Now / Closed** badge; Friday ka break bhi)
- Portal parser ne pehle `1:30 PM - 2:00 PM` Friday break likha tha — ab **12:30 PM / 2:00 PM** ho gaya.

### Terms & Conditions (client ki printed slip se, 9 sharten)
`CLIENT_CONFIG.invoiceTerms` — heading + 9 numbered points (refuse right, old/damaged at customer's risk,
opinion final, delay, liability = half cost, whoever presents receipt, lost receipt, 10-din rule, curtain colour).

### "Baar baar save na karna pare" — migration
`db.js` load par (idempotent):
- `timingsCustom` / `termsCustom` flag — owner Settings / Invoice Customize se badle to app **overwrite nahi** karta.
- Warna khali / purani default value (jaise `Items not collected within 30 days…`, `8:00 AM - 1:00 PM`) **khud replace** ho jati hai.
- Purane browser profile, cloud se aaya data — sab par yeh lagta hai; client ko Settings kholne ki zaroorat nahi.

### Invoice par dikhna
- Thermal slip: "SHOP TIMINGS" block + `TERMS & CONDITIONS` heading + 9 points, chhote font me (paper par fit).
- PDF: har copy ke neeche timings (wrap) + poore terms (wrapped, numbers bold).
- **Sirf customer copy** par terms — office copy compact rehti hai.

### Files badle
`client-config.js` (timings + terms), `db.js` (BRAND.termsText + migration), `invoice.js` (terms block + customize me bara box),
`invoice-pdf.js` (timings wrap + terms), `settings.js` (timings box 6 rows + `timingsCustom`).

### Tests
`tshopinfo.js` 18 ✓ — timings parse, 9 terms, purani install migration, **owner ke custom values safe**, khali values bhar jati hain.
Version: `?v=20261122.9`, sw `v51`.

---

## 15Q. Invoice: logo MUST + ek page + CUT aakhir me + office copy alag page + CelineSoft credit
**Client ki requirement (24 Nov 2026):** *"BRAND ka logo must hai invoice p"*, *"invoice chaye kitni b bhari ho print page 1 p he hogi"*,
*"iska ju cut hai woh pooori invoice print hone k baad hoga"*, *"office copy b alag nikelygi"*, aakhir me developer logo + naam + number.

### Kya kiya
1. **Logo kabhi na chhute** — `invoiceLogoSrc()` helper: pehle owner ka uploaded `logoImage`, warna bundled
   `assets/img/brand-logo.png`. Customer slip ka `logoBlock` ab **unconditional** hai (pehle `showLogo ?` ke andar tha),
   office copy aur thermal (1-bit) mode bhi same rule par. PDF me logo `assets/js/brand-assets.js` (embedded, 32 KB JPEG)
   se aata hai — file missing ho jaye tab bhi logo print hota hai.
2. **Ek page par poora invoice** — `utils.js` print doc me `fitSlipsToPage()`: print se pehle har `.print-slip` ki asli
   height naapta hai aur agar page (297 mm − 10 mm safety) se bari ho to `transform: scale()` se chhota karta hai
   (width ulta barhti hai, is liye line-wrapping bilkul same rehti hai). Minimum 42% tak. CSS me `.print-slip { page-break-inside: avoid }`.
3. **CUT line sirf poori invoice ke baad** — HTML slip me CUT page ke aakhir par; PDF me terms → CelineSoft credit →
   phir `CUT HERE` (dono taraf dashed, beech me saaf text, pehle '- - -' text line ke ooper aa raha tha).
4. **Office copy apni ALAG copy/page** — HTML print me `.print-page-break` + page-break CSS; PDF me `doc.addPage([80,297])`.
   Office copy ka format bhi naya: `kv` table (Booked / Delivery / Customer / Phone / Pieces / Cashier),
   items + rate, Gross / Discount / **Purana Baqi** / Delivery / **NET TOTAL** / Paid / **DUE**. Compact copy
   (terms sirf customer copy par) taake apni page par poora aa jaye.
5. **CelineSoft credit invoice ke aakhir me (dono copies)** — `buildDeveloperCredit()`:
   `assets/img/celinesoft-thermal.png` (transparent, thermal-safe — dark background 1-bit printer par black dabba ban jata tha)
   + `Designed & Developed by: CelineSoft` + `Contact: 0302-8244803`. PDF me bhi wahi (embedded PNG), office copy par single line.
6. `invoiceShowTerms` ab **default ON** (pehle `=== true` tha is liye terms chhup jate the).
7. Print CSS ke `td:first-child { 46% }` ne `.dev-credit` / timings jaise poore-chaurai blocks ko squeeze kar diya tha →
   inhein `.block-wide` / `.dev-credit` par `width:100%` de diya. Invoice no. / phone / tareekh `.nw` (nowrap) — ab tootta nahi.

### Nayi files
- `assets/js/brand-assets.js` — embedded brand logo (JPEG) + CelineSoft logo (PNG) → PDF ke liye (offline bhi chalega).
- `assets/img/celinesoft-thermal.png` — 393×115 transparent thermal-safe CelineSoft logo.
- `assets/img/celinesoft-logo.png`, `celinesoft-credit.png`, `celinesoft-badge.png` — upload se banaye gaye variants.

### Tests
`tfitoffice.js` (naya, 26 ✓) — logo must, credit text, office copy alag page, one-page CSS + auto-fit, real iframe print.
`tpdf.js` +4 ✓ (credit order, CUT se pehle, office copy alag page). `tprintfix.js` / `tprintiframe.js` column widths update.
Sab suites green: tshopinfo, tprevbal, tpdf, tprintfix, tprintiframe, tpriv, tpriv2, tfitoffice, test_recovery.
Version: `?v=20261123.0`, sw `modern-dry-cleaners-pos-v52` (precache me brand-assets + celinesoft-thermal).

---

## 15R. Invoice header: INVOICE NO. / PIECES / PACKAGING — bare bold center
**Client ne photo share ki (24 Nov 2026):** *"Pieces showing woh itna chota chota hogaya hai... even invoice number bhi.
I want ke INVOICE number BIG BOLD show ho aur center mein show... proper number of pieces show ho big...
aur Hanger, Fold ya Mix wagera show ho, taqai customer ko proper details milein."*

### Kya badla
- **Invoice No.**: ab alag full-width box (3px border), label `INVOICE NO.` center, number **~2.5× font** bold center
  (`invoiceNoSize`, `.inv-big-no`, nowrap — kabhi tootta nahi). HTML slip + PDF dono me.
- **Pieces**: chhota gol circle khatam → `PIECES` box, number **~2.6× font** bold (`piecesSize`).
- **Packaging**: naya box `PACKAGING` + bara label — `HANGER` / `FOLD` / **`MIXED`** (`both` ka purana label "BOTH / MIXED" tha).
- **Emoji hata diye** (`🧥 📦 🧺`) — thermal printer par ye dabbe ban jate hain; ab sirf saaf TEXT.
- Office copy par bhi wahi header (bara number + Pieces + Packaging boxes). Duplicate "Pieces" kv row hata di.
- PDF (`invoice-pdf.js`): `roundedRect` me bara `#INV-xxxx` (15.5pt, customer / 12pt office), neeche do boxes
  PIECES (13pt) + PACKAGING (9.2pt). Total height sirf ~32mm — customer copy ab bhi **ek page** par (2 page = customer + office).
- 1-bit thermal ke liye sab border solid black, koi shading nahi.

### Tests
`tfitoffice.js` +7 ✓ (bara number, pieces, packaging 3 labels, emoji-free, center) — total 33 ✓.
Baqi suites green: tpdf (2 page: customer + office, credit/cut order), tprintfix, tprintiframe, tshopinfo, tprevbal, tpriv, tpriv2, test_recovery.
Version: `?v=20261123.1`, sw `modern-dry-cleaners-pos-v53`.

---

## 15S. "CUT HERE" sirf printer par + CelineSoft credit page 1 par
**Client (24 Nov 2026):** *"invoice ka ju page hai woh CelineSoft aur contact details hai uske baad cut ho... yeh Software Designer ki
details bhi page 1 mein hi adjust karo... aur ju yeh CUT HERE likha hai woh jab invoice print hogi ya customer ko invoice jayegi
PDF us mein show toh nahi hoga na?"*

### Jawab / behaviour
- **PDF (customer ko WhatsApp/e-mail):** ab customer copy par **CUT HERE nahi** aata. Sirf 2 page: page 1 = poori invoice
  (logo, INV no., pieces, packaging, customer, items, totals, timings, terms, **CelineSoft credit**), page 2 = OFFICE COPY.
  Code: `buildInvoicePdf(order, { cutLine: true })` — sirf printer wali slip me cut line aati hai (`wantCut`).
- **HTML print (printer):** CUT line kabhi bhi page 1 ke aakhir par hi lagti hai (content ke beech me nahi).
- **CelineSoft credit page 1 par fit:** print CSS compact kiya (`@media print`): logo 15mm, terms heading 8.6px /
  points 7.2px (parhne ke qabil), credit logo 9mm, section margins 2px. Naapa gaya: **customer slip = 244 mm of 297 mm** →
  aaram se ek page par, aur auto-fit (scale) reserve mein hai agar owner items/terms zyada kare.
- Office copy par bhi CelineSoft logo + naam + number (chhota, PDF me bhi).
- PDF me invoice-no box ki height fix (16mm) — number ab box ke andar center, office copy me bhi.

### Tests
`tpdf.js` +2 ✓ (customer PDF me CUT nahi; office copy alag page). Sab suites green.
Version: `?v=20261123.2`, sw `modern-dry-cleaners-pos-v54`.

---

## 16. AUTO SYNC FIX (v20261124.0 / sw v55) — "sync ka bohat issue"
**Client:** *"Auto SYNC hona chahiye direct. Apne system par client ki website kholi, mere paas data sync ho kar nahi aaya."*

### Asli wajahaat (diagnose kiye)
1. **Naye PC ka khaali data cloud ko mita raha tha.** Login/boot par `push()` **pehle** chalta tha (naya PC ka seed),
   `pullAndMerge()` baad mein → cloud par 0 orders. Isi liye "client ki website kholi, data nahi aaya."
2. **REST fallback kabhi chalta hi nahi tha:** probe `/<root>/.json` par jaata tha → rules sirf `/shops/{id}` par hain →
   401 → REST mode reject. (Aaj live check: root = 401, `/shops/modern-laundry-main` = 200.)
3. **Firebase SDK load par koi timeout nahi tha** → gstatic block/slow ho to sync hamesha ke liye "jod raha hai…" par atak.
4. `push()` fail hone par sirf console warning — dirty flag memory mein, reload par bhool jata tha, retry nahi.
5. Real-time listener mar jane par koi backup nahi (kabhi 20s REST poll tha hi nahi).

### Fix
- **PULL PEHLE, PHIR PUSH** har jagah (`ensureCloudConnected`, `cloudAutoInit`, login-sync, quick enable, reconnect).
- **Wipe guard:** `_beforeFirstPull = true` jab tak cloud se data na aaye push bilkul nahi; `_remoteIsEmpty()` — agar cloud
  khaali aur device par asli data hai to cloud ko device ka data se replace kiya jata hai (seed se overwrite nahi).
- **Auto-sync timing:** save ke **0.8s** baad push; dirty flag `localStorage` mein (reload ke baad bhi yaad);
  har **20s** flush + **5s** retry (fail par); `online` aur tab wapas aane par foran push; reconnect har **15s**.
- **Backup polling:** `_startPullPolling()` — listener fail ho jaye tab bhi har 20s cloud se naya data.
- **SDK 8s timeout + REST fallback** (`/shops/{id}` probe). REST ab kaam karta hai.
- `getShopId()` kabhi khali nahi (default `modern-laundry-main`), localStorage safe wrappers (`lsGet/lsSet`).
- **UI:** header mein live ☁️ pill (Sync ON / Bhejna baqi… / Save hua ✓ / ⚠️ masla) — click par details +
  "Abhi sync karein". Settings → Cloud Sync par bhi live status (cloud se aaya / cloud par gaya).
- Recovery popup se pehle **4 auto-retries** (faaltu popup nahi).

### Tests
`tsyncfix.js` (22 ✓ — merge safety, wipe guard, timings, live cloud read) aur
`tsynclive.js` — **asli Firebase RTDB** ke sath end-to-end: naya khaali device pull karta hai (cloud nahi chhera),
purana device order push karta hai, naya device khud le aata hai, khaali push cloud data nahi udata (baseline restore).
Version: `?v=20261124.0`, sw `modern-dry-cleaners-pos-v55`, build tag `cloud v20 (auto-sync, wipe-safe)`.

---

## 17. PIECES PER UNIT (v20261124.1 / sw v56) — "Suit 3 Pcs = 3 pieces"
**Client:** *"Invoice p pieces galat dikhte hain — 3PC Suit / 2Pc Suit / Kurta Shalwar bhi quantity ki tarah hain.
Products page mein column add karein jahan product ki quantity ho, phir invoice aur Hanger/Shopper inventory sahi gine."*

### Asli bug
`pieces` sirf cart quantity thi. 1 × "Suit 3 Pcs" → **1 piece** (hona chahiye 3), is liye invoice, Hanger/Shopper
deduction, orders list, ledger — sab kam ginte the.

### Fix
- `DB.piecesPerUnit(product)` — product ka `piecesPerUnit` (1–50). Na ho to `DB.guessPiecesPerUnit(name)`
  (naam se: "Suit 3 Pcs"/"3PC"/"Bridal" → 3, "Suit 2 Pcs"/"Shalwar"/"Kurta"/"Skirt Suit" → 2, baqi 1).
- `DB.orderPieces(order)` = Σ (qty × pieces-per-unit); line par `pieces` snapshot.
- **Products page:** naya column **"Pcs / Unit"** (inline editable, >1 par blue). Add/Edit form mein bhi field +
  live hint. Admin button **🔢 Pcs Auto-Fix** — sab products naam se detect + purane orders recalc.
- **Migration (idempotent):** load par jis product par `piecesPerUnit` nahi, us par guess bhar diya jata;
  `piecesCustom: true` wali owner value kabhi nahi badalti. `insert('products')` par bhi auto-guess.
- **Purane orders:** `DB.recalcOrderPieces()` — ek dafa (flag `_piecesRecalcV = 2`) har order par pieces snapshot +
  total; sirf pieces field bharti hai, amounts/number ko chhoota nahi. Idempotent.
- **Counting har jagah:** `invoice.js` (customer + office copy), `invoice-pdf.js`, `inventory-auto.js`
  (hanger = pieces for hanger/mixed, shopper = pieces always), `orders.js`, `ledger.js`, `whatsapp.js`.
- **POS cart:** line par `3 pcs/unit = 6 pieces` badge (cashier ko foran pata chale).
- Invoice par item ke aage `(3 pcs)` **nahi** dikhaya (client ki choice) — sirf bara PIECES box.

### Tests
`tpieces.js` (26 ✓) — naam detection 14 case, order pieces, hanger/shopper usage (Hanger 9 + Shopper 9 / Fold 0 + 9),
purane orders recalc + idempotent, owner value safe. Baqi sab suites green.
Version: `?v=20261124.1`, sw `modern-dry-cleaners-pos-v56`.

---

## 18. WhatsApp ke sath Invoice PDF (v20261124.2 / sw v57)
**Client:** *"Jab customer ko WhatsApp karte hain invoice details to wahaan par invoice PDF bhi jaye — customer ke paas proper colour
copy jaye, professional look aaye."*

### Kya bana
- **Status dialog me naya option:** `📄 Invoice PDF bhi bhejein` (default **checked**, `settings.whatsappAttachPdf` me yaad rehta hai)
  aur do buttons: **`📱 Message Only`** (purana raasta) aur **`📄📱 Send WhatsApp + PDF`** (naya).
- **`MDC_PDF.sendInvoicePdfOnWhatsApp(order, text)`**
  - Phone/tablet: `navigator.share({files:[pdf]})` → WhatsApp → chat → send (ek tap).
  - PC: PDF save + WhatsApp chat (professional caption pre-filled) — user sirf 📎 attach karta hai.
  - wa.me link se file attach nahi ho sakti (browser limitation) — is liye yeh hybrid raasta, UI me saaf hidayat.
- **Professional caption** (`defaultPdfCaption`): `*Shop*` + customer naam + invoice no. (bold) + Pieces + Amount + Delivery + phone.
- **WhatsApp picker** me bhi seedha button: `📄 Invoice PDF WhatsApp par bhejein`.
- WhatsApp log me `channel: 'whatsapp-pdf'` darj hota hai (audit).
- PDF jaisi customer ko jati hai: **koi CUT HERE nahi**, page 1 poori invoice (logo, bara INV no., PIECES, terms, CelineSoft credit),
  page 2 office copy. (Pehle hi 15S me set hai.)

### Tests
`twapdf.js` (20 ✓) — dialog option, preference, PDF build (156 KB valid), caption (pieces 3+1=4), wa.me format.
Baqi sab suites green (13 suites + recovery).
Version: `?v=20261124.2`, sw `modern-dry-cleaners-pos-v57`.

---

## 19. PRINT CHHOTA AA RAHA THA (v20261124.3 / sw v58) — fix
**Client (screenshot):** *"Print out bohat chhota aa raha hai, adjust nahi. Scale 100% hai phir bhi bohat ziyada chhota print out."*
Screenshot me `3 sheets of paper` bhi dikh raha tha.

### Asli wajah (naap kar sabit)
1. **Print iframe ki width `0px` thi** (`width:0;height:0`). Is liye auto-fit jab slip ki height naapta tha to browser
   **har line ko 0 chaurai me toot** deta tha → height **684mm** naapi gayi (asli 239mm).
   Auto-fit ne `292/684 ≈ 35%` scale laga diya → print bohat chhota. **Yeh bunyadi bug tha.**
2. `@page { size: 72mm auto }` — Chrome `auto` height par `3 sheets of paper` bana deta tha.
3. Auto-fit ka minimum 42% tha (parhna mushkil).

### Fix
- Print iframe ko **asli paper chaurai** (`72mm`) + `297mm` height, `left:-10000px` par (user ko nahi dikhta).
  Ab naap sahi hoti hai → **scale = 100%**, slip 239mm me fit.
- `@page size: {paper}mm {pageH}mm` — fixed height: ek copy **297mm**, customer+office **594mm** (exactly 2 page, teesra nahi).
- Auto-fit minimum **78%**; slip pehle se fit ho to **bilkul** chhoti nahi hoti.
- `resetSlipScale()` — print ke 1.2s/4s baad transform hata diya jata hai taake preview 100% size dikhaye.
- **Naya control:** Settings → Thermal Print Setup → **"Print ka size"**:
  `Normal (auto-fit, 1 page)` / **`Bara (100% — bilkul chhota nahi)`** (`settings.printSizeMode`).
- Screen par bhi slip ka sahi print size (font 11px, big no. 26px) — ghalat-fehmi khatam.

### Proof (naap)
```
Sahi chaurai (72mm) : slip = 239 mm
0-width iframe (purana) : 684 mm  → 2.9× lamba → auto-fit 35%
Ab: 239mm ≤ 292mm → scale 100% ✅
```
### Tests
`tprintsize.js` (naya, 16 ✓) + updated `tprintiframe`/`tprintfix`/`tfitoffice`. Sab 15 suites green.
Version: `?v=20261124.3`, sw `modern-dry-cleaners-pos-v58`.

---

## 20. Print repeat (33 pages) + size fix — `?v=20261124.4` / sw `v59`

### Client ka masla
Print par **wohi invoice 30+ dafa** aa rahi thi (33 pages) aur size **chhoti** aa rahi thi.

### Asli wajah (PDF se pakri gayi)
Client ne jo PDF bheji: **33 pages, har page 612×792 pt (Letter)** — page 2 customer copy,
pages 3–33 wohi copy repeat. Teen wajah thin:
1. Slip `page-break-after: always` + andar ke elements `position: absolute` → Chrome ek hi
   block ko baar baar repeat karta hai.
2. Slip ki height content se kam/zyada → page se bahar overflow → repeat.
3. **`html` ki width 80mm thi magar paper 72mm** → Chrome 8mm overflow ko shrink kar ke
   poora print chhota kar deta tha **aur right side cut hoti thi**.

### Fix (final)
- `.print-slip`: **fixed height nahi** — `height:auto`, `overflow:visible`, content ke
  mutabiq. Har copy ke baad `break-after: page` → **exactly 2 pages** (customer + office),
  33 nahi. `#printArea *` par `position: static` — repeat ki jarh khatam.
- `html` aur `body` **dono ki width = asli paper** (`invoiceRawPaperMm`, default 72mm).
  → koi horizontal shrink nahi, koi cut nahi.
- **Koi transform/scale nahi** (100% print). Pehle `transform: scale()` aur baad me
  `resetSlipScale()` print ke douran scale hata deta tha — dono hata diye.
- Print hamesha 100% se shuru: agar ek roll page (297mm) me fit hai to **bilkul waisa hi**.
  Bhaari invoice ke liye **3 compact darje** (cmp1 → cmp2 → cmp3: padding, line-height,
  logo, terms size) — text jitna bara mumkin ho. Sirf uske baad **font step-down**
  100% → 70% (3% qadam). 70% se neeche kabhi nahi.
- `pageH`/`copiesCount` (594mm do-copy page) ka purana hisaab **hata diya** — print dialog
  me ab sirf 72mm × 297mm.

### Proof (asli print doc, WeasyPrint + real 72mm roll)
```
items │ page │ height (289mm = 1 page)
   4  │  1   │ 256 mm   (level 2, font 100%)
   6  │  1   │ 276 mm   (level 2, font 100%)
   8  │  1   │ 280 mm   (level 3, font 100%)
  10  │  1   │ 286 mm   (level 3, font 94%)
  12  │  1   │ 290 mm   (level 3, font 88%)
  15  │  1   │ 291 mm   (level 3, font 79%)
customer + office  →  exactly 2 pages (33 nahi)
```
### Tests
Naya `tprintpages.js` (16 ✓) + updated `tprintsize`/`tprintfix`/`tfitoffice`/`tprintiframe`.
Sab **16 suites + test_recovery** green.
Version: `?v=20261124.4`, sw `modern-dry-cleaners-pos-v59`.

### 20.1 CUT LINE — credit ke foran baad (`?v=20261124.5` / sw `v60`)

Client: *"Page 1 customer copy me Celinesoft + developer details ke baad foran cut aana chahiye…
phir page 2 Office copy me bhi same."*

- `.print-slip .dev-credit::after` — credit block ke neeche **`✂ - - - CUT HERE - - - ✂`**
  + `border-bottom: 2px dashed #000` (roll wahin se kaata jaye).
- **Dono copies par** (customer + office), kyunki dono `.dev-credit` se khatam hoti hain.
- Sirf **PRINT** par — customer PDF / WhatsApp copy me nahi
  (`invoice-pdf.js` me `wantCut = opts.cutLine === true`, WhatsApp `cutLine` nahi bhejta).
- Cut line content ke saath hi naapti hai (::after) — koi extra page nahi. Page count 2 hi rehta hai.
- `tprintpages.js` me 5 naye asserts (21 ✓ total).

### 20.2 Invoice layout upgrade (`?v=20261124.6` / sw `v61`)

Client ki 6 requests — sab baked in (idempotent migration `_logoBigV`):

| # | Request | Fix |
|---|---|---|
| 1 | "BRAND ka logo big karo, bohat chota hai" | `invoiceLogoSize` 70 → **100%**, `invoiceLogoMaxMm` 20 → **32mm**; print cap `.inv-logo max-height: 40mm` (cmp1 32, cmp2 26, cmp3 20, cmp4 16) |
| 2 | "Booking/Delivery date kareeb kareeb" | kv table `table-layout:fixed` (46/54), har row `padding:5px`, `line-height:1.4` — saaf alag rows |
| 3 | "Item ke barabar QTY ka column, phir amount" | Naya **ITEM \| QTY \| AMOUNT** (52%/16%/32%), rate `@ Rs. x` naam ke neeche chhote mein |
| 4 | "Discount bhi dikhao — kitna diya" | `DISCOUNT (12.5% off)` + `− Rs. 130`; loyalty alag row; label sirf tab chhupta hai jab discount ho hi na |
| 5 | "Shop timings Portal se" | `inv-timings` block — `settings.shopTimingText` (Portal → Shop Timings), default ON |
| 6 | "Terms & Conditions bhi add karo" | `invoiceShowTerms` default **false → true**; 9 terms page 1 par |

Plus: page-fit ab **5 compact levels** (cmp1…cmp4) + font step-down floor **65%**, target `297 − 14mm` safety taake **cut line hamesha page 1** par credit ke foran baad rahe.

Naap (asli 72mm roll): 3 items → 1 page 275mm · 5 items → L4 · 8 items → L4 + font 91% · 12 items → 76%. Customer + office = 2 pages.

`tprintpages.js` ab **28 ✓** (naye 7 asserts). Sab 16 suites + recovery green.
Version: `?v=20261124.6`, sw `modern-dry-cleaners-pos-v61`.

### 20.3 Bara logo + readable Terms (`?v=20261124.7` / sw `v62`)

Client: *"logo abi aur big karo"* + *"terms & conditions bohat choti aari hain — due amount jitni readable ho"*.

**Logo (aur bara):**
- `invoiceLogoSize` 100% (poori roll chaurai), `invoiceLogoMaxMm` **32 → 45mm**, migration `_logoBigV = 2`.
- Print caps: base **56mm**, cmp1 **46**, cmp2 **38**, cmp3 **30**, cmp4 **20mm**.
- Header ki 4 lines (tagline/address/phone) 13px → **9.6px** — jagah logo ko di.

**TERMS (readable):**
| Level | Pehle | Ab |
|---|---|---|
| base | 7.2px | **10.5px bold** |
| cmp2 | 6.8 | 9.6 |
| cmp3 | 6.1 | 9.2 |
| cmp4 | 5.7 | **9.4** |

Rows ka gap 2px → 1px (jagah bachti hai, size barhta hai).

**Jagah kahan se aayi (layout saaf kiya):**
- `★ CUSTOMER COPY ★` band ab INVOICE box ke andar (pehle alag full-width band tha — ~10mm bachta hai).
- Item ka rate `@ Rs. x` chhote inline (pehle `@ Rs. x` alag line leta tha).
- Timings ab `invoiceShowFooter` se ALAG (`s.shopTimingText`) — thank-you band karne se timings nahi jaati.
- `.inv-head`, `.inv-footer`, `.inv-timings`, `.inv-no-box` classes — print par sab control me.

**Naap (asli 72mm roll, `cmp4` = sab se compact level):**
```
3 items (aap ka INV-078)          → 1 page  293 mm   100% font
2 items (chhoti invoice)          → 1 page  281 mm   100% font
```
Customer + office = 2 pages. Cut line hamesha page 1 par credit ke foran baad.

`tprintpages.js` ab **32 ✓**. Sab 16 suites + recovery green.
Version: `?v=20261124.7`, sw `modern-dry-cleaners-pos-v62`.

### 20.4 POS Rozana Items + Purana Baqi (`?v=20261124.8` / sw `v63`)

Client ke 4 points (round 3):

| # | Client ne kaha | Kya bana |
|---|---|---|
| 1 | "daily use items (Shalwar Suit, Open Shirt, Dress Pant, Bedsheet) ek side baar par — ek click me cart" | POS ki **left rail `⭐ Rozana Items`** — 12 default items, ek tap = cart me |
| 2 | "side bar bohat chota hai — bada, mota karo, naya colour" | Sidebar **250 → 280px**, dark navy gradient, bara logo (104px), mota text (14.5px / 800) |
| 3 | "New Customer me column — cashier purana baqi enter kar sake" | Customer form me **Purana Baqi (Rs.) + Note** box; list me **`Baqi`** column |
| 4 | "invoice/customer pick par RED alert — client ko inform karo" | Cart + booking form me **RED alert** (breakdown: register baqi + pichli invoices) |

**Rozana Items rail (naya):**
- Data: `DB.quickPicks` table `{ id:'qp_<productId>', productId, sort, createdAt }`; defaults `QUICK_PICK_DEFAULTS` (Shalwar Suit, Open Shirt, Dress Pant, Suit 2/3 Pcs, Kurta, Coat, Bedsheet Double/Single, Blanket Double, Dupatta, Shalwar Suit (Press)).
- One-time seed `settings._quickPicksV = 1` — cashier list khud badle to dobara seed **nahi** hogi.
- Item par **qty badge** + `in-cart` green highlight; tap = `addToCart()` + click sound.
- **✏️ editor**: searchable checkbox list (`#qpList` rail ke head par).
- Product tile par **⭐ button** = `DB.toggleQuickPick()` (add/remove, ek click).
- Layout: `.pos-layout` **3 columns** — `200px | 1fr | 360–420px` (1500px+ par `230px`, 1280px par `160px`, tablet/mobile par horizontal strip).

**Purana Baqi:**
- Field: `customer.openingBalance` (Rs.) + `customer.openingNote` — **naya customer banate waqt** hi record (purana register/paper).
- Total baqi = `openingBalance` + us ke orders ka `due` (cancelled orders chhor kar) — `customerOpenBalance()`.
- **RED alert** `#prevBalAlert` cart me: naam, total, breakdown (`register: Rs. X • pichli invoices: Rs. Y`), **➕ Invoice me shamil karein** / **Is dafa nahi**.
- Booking modal me bhi wahi red block (`#prevBalBanner`), customer milte hi auto dikhta hai.
- Customers page: **`Baqi`** column (red) + order history modal me top par purana baqi + note.
- Jahan `prevBalance` invoice me add ho jaye, grand total me shamil hota hai (discount sirf current bill par lagta hai).

**Tests:** `tquickpicks.js` (**29 ✓**), `topeningbal.js` (**26 ✓**), `tprevbal.js` 9 ✓. Sab 18 suites + recovery green.

Version: `?v=20261124.8`, sw `modern-dry-cleaners-pos-v63`.

### 20.5 Purchase Order / Vendor Invoice — Thermal print (`?v=20261124.9` / sw `v64`)

Client: *"purchase order mein print ka option hai — uski setting aisi karo ke thermal printer ke liye proper fit ho; abhi jo layout hai woh thermal ke liye design nahi."*

**Root cause (kyun toota hua aata tha):** PO print `printElement()` se guzar raha tha jo **invoice** ki CSS inherit karti hai —
`table td:first-child { width:46% } / td:last-child { width:54% }`, `.invoice-page` 520–700px, terms + `CUT HERE`
aur 297mm fixed page. 4-column PO table par ye rules lagne se rate/amount bahar nikal jate the aur 3–4 page nikalte the.

**Naya design — `buildPOSlip(po)` (thermal-first):**

| Cheez | Purana | Ab |
|---|---|---|
| Layout | invoice CSS (520px) | `.po-slip` — **80mm** (58mm par `.po-58`), screen preview = print |
| Columns | Qty/Rate/Amount bikhre hue | **ITEM 46% · QTY 12% · RATE 20% · AMOUNT 22%** (fixed, kuch cut nahi) |
| Rang | purple/blue UI rang | sirf **black & white** (thermal 1-bit) |
| Emoji | 🧺 📞 💰 | **hataye** (thermal emoji print nahi karta) |
| Height | 3–4 page | content ke mutabiq: 2 items **77mm**, 12 items **115mm** (ek parchi) |
| Cut | — | niche dashed **cut line** (roll wahin se katey) |
| 58mm roll | — | Settings `invoicePaper:58` → slip khud patli |

**Purani cheezein jo mojood hain:** shop logo (grayscale, 26mm), shop name + tagline + address/phone,
PO No, date, vendor (naam/contact/phone), item-wise rows, `2 types • 46 pcs`, TOTAL / Paid / DUE / Status,
notes, vendor + authorized signature line, footer.

**Weekly Vendor Invoice** bhi wahi thermal slip: item-wise summary (4 columns) + PO list 3 columns
(PO/date • qty • total) + GRAND TOTAL / Paid / OUTSTANDING. Purana 700px 6-column layout gaya.

**Print engine (`utils.js`):** naya `docSheet: true` mode —
`printElement(el, { docSheet: true })` → clone se `invoice-page` class hatti hai, `body.doc-sheet` +
`#printArea.doc-sheet` lagti hai, jis se invoice ke 46/54 column, terms aur `CUT HERE` rules **band** ho jate hain
(PO ki apni `po-items` / `po-kv` tables safe rehti hain). Invoice print bilkul waisa hi hai — 18 suites green.

**Naap (asli 80mm roll, WeasyPrint proof):**
```
2 items, note ke sath   → 1 page, content 77 mm   (kaghaz 77mm)
12 items, note ke sath  → 1 page, content 115 mm
right edge overflow     → 0 (koi text cut nahi)
```

**Files:** `pages/purchaseOrders.js` (`buildPOSlip`, naya `openPOInvoice`, naya `showWeeklyInvoice`),
`assets/css/style.css` (PO slip block + print block), `assets/js/utils.js` (docSheet mode).
**Tests:** `tposlip.js` **31 ✓**, `tposlip58.js` **9 ✓**. Sab 20 suites + recovery green.
**Preview:** `preview/po-thermal-preview.html` (80mm + 58mm side by side).

Version: `?v=20261124.9`, sw `modern-dry-cleaners-pos-v64`.

### 20.6 Expenses bug + Data-Safety (`?v=20261125.1` / sw `v65`)

Client: *"expense add karte waqt typing me zyada waqt lagta hai to page expire ho raha hai / expense add nahi ho raha; kal fast entry ki to bhi record nahi hui"* + *"system proper Firebase se merge kar raha hai na? muje dar hai client ka data khayeen remove na ho jaye."*

#### A) Expense entry — asal wajah aur fix
**Wajah (code se sabit):** cloud sync har remote change par `app.go(app.current)` chala deta tha (4 jagah, 400–600ms baad).
Cashier jab Add Expense form bhar raha hota, tab hi sync ka naya data aata aur **poora page dobara render** ho jata —
likhi hui entry gayab. Isi liye "page expire ho raha hai" mehsoos hota tha (aur save dabane se pehle kuch bachta nahi tha).

**Fix:**
| Cheez | Ab |
|---|---|
| Auto refresh | `userIsBusyTyping()` — form/modal me kaam ho raha ho to refresh **nahi** hota (sirf toast "naya data aa gaya") |
| Draft | har field ka **auto-save draft** (350ms debounce) — refresh/crash ke baad form wapas bhara milta hai + chip "🛟 Draft save ho gaya" |
| Save | Save se pehle draft likha jata hai; **Ctrl/Cmd+Enter** = turant save (fast entry) |
| Cancel | adhoora draft ho to confirm poochta hai (ghalti se delete na ho) |

#### B) Sync integrity — "data na jaye"
1. **Pull-fail latch:** cloud se data na aaya → **push band** (`_pullOk=false`). Pehle adhoora local data cloud ko overwrite kar sakta tha.
   (Cloud **khaali** ho to push jaiz — naya shop bootstrap.)
2. **Anti-wipe guard:** kisi table me local count > cloud count → us table ka data **nahi mitaya**, naya version cloud se liya.
   `mrLaundryAntiWipe` me record. (Jaan boojh kar delete `_deleted` tombstone se jata hai — guard us par nahi lagta.)
3. **Pending queue:** har `DB.save()` par badli hui tables `mrLaundryPendingSync` me (localStorage) — net/connect na ho to baad me khud jati hain.
4. **Verification:** push ke baad cloud se ginti milai jati hai (expenses/orders); kam mile to header par ⚠️ + Settings me wajah. `cloudVerify()` har 60s.
5. **Header pill** ab sach bolta hai: `Cloud par mehfooz ✓` / `N tabdeeli baqi` / `⚠️ Cloud par data kam`.
6. **Rescue snapshots (IndexedDB):** poora DB har 2 minute me 3 copies (`db_rescue_*`) — Settings → **🛟 Rescue Copies** se wapas.
7. **Settings → 🛡️ Data Health & Recovery:** expenses/orders/customers count, cloud connected?, Shop ID, bhejna baqi, last push/pull, verification, guard, error — sab ek jagah + "Check dobara" / "Backup abhi".

**Tests:** `texpense.js` **18 ✓**, `tsyncguard.js` **13 ✓**, `thealth.js` **18 ✓**; sab 22 suites + recovery green
(`tcloudauto`/`tinvoices` bhi — pull-latch ke baad bootstrap wapas chalu).
**Preview:** `preview/expenses-datasafery-preview.html`.

Version: `?v=20261125.1`, sw `modern-dry-cleaners-pos-v65`.

### 20.7 Auto Screen Fit — har screen / zoom / mobile (`?v=20261125.2` / sw `v66`)

Client: *"website ko auto screen adjust wala kuch karo — ju screen size ho woh us mein fit ho jai (laptop zoom in/out, customer mobile ya tablet par khole)."*

**Nayi files**
| File | Kaam |
|---|---|
| `assets/css/autofit.css` | fluid tokens + saare breakpoints (sab sheets ke **baad** load hoti hai) |
| `assets/js/autofit.js` | tables ke cell par column label, mobile ki asli height (`--app-vh`), zoom/rotate par refit |

**Fluid tokens:** `--af-pad`, `--af-gap`, `--af-fs-title/sub/body` = `clamp()`; `--sidebar-w: clamp(212px, 17vw, 288px)`.

**Breakpoints (browser zoom inhe hi trigger karta hai)**

| Screen / zoom | Kya hota hai |
|---|---|
| 1800px+ (TV) | sidebar 300px, page max 1720px center, tiles 180px |
| 1400px (zoom 125–150%) | POS 2 columns, tiles 132px |
| 1180px | stats 180px min, topbar ka sub-text chhupta |
| 900px (tablet) | POS 1 column, stats 2-per-row, forms 2-col, modal 96vw |
| 600px (phone) | sab 1 column, **inputs 16px** (iOS khud zoom nahi karta), **tables → cards** |
| 400px (chhota phone) | padding 8px, chhote buttons |
| height ≤520 + landscape | modal/sidebar scroll, POS auto height |

**Mobile tables → cards:** `autofit.js` har `table.tbl` ke cell par `data-label` (column ka naam) lagata hai;
600px se neeche har row card banti hai aur `Date / Expense / Amount` labels ke saath value dikhti hai.

**Safety:** `overflow-x: hidden` (page kabhi chaura nahi), `img/video/svg max-width:100%`, har flex/grid cell
`min-width:0` (lamba naam box ko na tore), `-webkit-text-size-adjust:100%` (iOS landscape text fix),
`viewport-fit=cover` + `visualViewport` (address bar/notch), touch devices par bade tap targets (min 42px).
`@media print` me autofit ka koi asar nahi — invoice print bilkul waisa hi.

**Files bhi update:** `portal.html`, `reviews.html` (customer-facing) me bhi autofit.css.

**Tests:** `tautofit.js` **37 ✓** (3 simulated screens: phone/laptop/TV; labels, colspan skip, breakpoints, print guard).
Sab 23 suites + recovery green.
**Preview:** `preview/autofit-preview.html` (laptop 1366 / tablet 768 / mobile 390 ek sath).

Version: `?v=20261125.2`, sw `modern-dry-cleaners-pos-v66`.

### 20.8 Vendor Invoice — koi bhi date range, thermal print (`?v=20261125.3` / sw `v67`)

Client: *"custom date, weekly, 15 days wagera ka print nikalna ho Purchase Order page se — thermal printer se proper print aayega? poore details ke sath?"*

**Jawab: haan.** Purchase Orders → **Generate Weekly Invoice** ab poora date-range invoice deta hai aur print wahi thermal slip hai jo PO ka hai.

**Presets (dialog me):** aaj ka · aakhri **7 din** · is hafte (Mon–aaj) · **pichla hafta** (Mon–Sun) · **aakhri 15 din** · **aakhri 30 din** · is mahine ka · pichla mahina · **custom tareekh**.

**Generate se pehle live count:** "✅ 12 PO • 252 pcs • Total Rs. 13,084 • Due Rs. 6,050" — ghalat range ka print bach jata hai.
**Option:** vendor ko **due/outstanding dikhana hai ya nahi** (3-column ya 4-column PO list khud chun jati hai).
**Validation:** khali range → warning; `From > To` → error.

**Slip par (80mm / 58mm):** logo, shop naam + address/phone, `VENDOR INVOICE`, range label
(*28 Nov – 12 Dec 2026 • 15 din*), vendor/contact/phone, period, `12 PO • 252 pcs`, print date,
**ITEM SUMMARY** (qty/rate/amount + TOTAL row), **PURCHASE ORDERS** (PO+date, pcs, total, due),
**GRAND TOTAL / Paid / OUTSTANDING / Total Pieces**, signature (vendor + authorized), cut line.

**Naap (asli 80mm roll, WeasyPrint proof):**
```
7 din,  12 PO × 10 items → 1 page, 161 mm
15 din, 12 PO × 10 items → 1 page, 174 mm   (~7 inch), koi column cut nahi
```
`tposlip.js` (30 ✓) + `tvendorinv.js` (**32 ✓**). Sab 24 suites + recovery green.
**Preview:** `preview/vendor-invoice-thermal-preview.html` (weekly / 15-din / custom, side by side).

Version: `?v=20261125.3`, sw `modern-dry-cleaners-pos-v67`.

---

## 21. BUG FIX — "PDF ban rahi hai…" par button atka reh jata tha (`?v=20261125.4` / sw `v68`)

**Client ki report:** WhatsApp dialog me **Send WhatsApp + PDF** dabane par button
"⏳ PDF ban rahi hai…" par **hamesha ke liye** ruk jata tha — PDF na banti thi, na koi error aata tha.
(Screenshot: `/uploads/image-20.png`)

### Asal wajah (code parh kar pakri)
`invoice-pdf.js` me purana flow yeh tha:

```js
if (built.file && navigator.canShare && navigator.canShare({ files: [built.file] })) {
  await navigator.share({ files: [built.file], ... });   // ⬅ yahan sab latak jata tha
  return 'shared';
}
```

- **Web Share sheet kabhi resolve/reject nahi karti** — iOS in-app browser, Android WebView,
  ya PC par (jahan share support bhi ho par sheet na khule) me yeh promise **hamesha pending** reh jati hai.
- `await` khatam na hone ki wajah se `whatsapp.js` ka
  `pdfBtn.disabled = false; pdfBtn.innerHTML = label;` **kabhi chalta hi nahi tha**
  → button permanently disabled + "PDF ban rahi hai…" + **koi toast nahi** = app hang lagta tha.
- PC par bhi share path try hota tha — wahan share sheet latakna aam baat hai.

### Fix (4 layer, defence in depth)
1. **PC par Web Share band** — `isHandheld()` (userAgent + maxTouchPoints + width). PC = seedha
   PDF download + WhatsApp chat. Share sheet sirf phone/tablet par.
2. **Har step par timeout** — `withTimeout()`: engine 14s, PDF build 20s, share 90s.
   Koi bhi step latke to aage badh jata hai, kabhi endless "ban rahi hai" nahi.
3. **Button ka safety unlock** — status dialog aur picker dono me 100s ka `setTimeout(unlock)`;
   plus har `return` path (`shared/cancelled/downloaded/error`) par button wapas chalu.
4. **Live progress strip** — `#waPdfProg`: "PDF engine tayyar… → Invoice PDF ban rahi hai… → Share sheet…"
   green progress bar ke sath. Purana toast() `ms` argument ignore karta tha — ab support karta hai
   (error / "📎 attach karein" wale message 8–9 second dikhte hain).

### Naye safety valves
- **⬇️ Only PDF** button (status dialog me) — share/WhatsApp par depend nahi, seedha download.
  Client jab sirf PDF chahta ho ya WhatsApp block ho.
- **Popup block** → `downloaded-manual`: PDF save hoti hai aur screen par **asli WhatsApp link**
  (`wa.me/92…`) ka button aata hai (koi dead end nahi).
- PDF engine der se load ho to `waitForEngine()` 12s tak intizar karta hai (slow internet / pehli dafa).

### Tests
| File | Kya check karta hai | Result |
|---|---|---|
| `twhatsapppdf.js` (naya) | PC/phone flow, share cancel, **hanging share**, share blocked, jspdf missing, build throw, popup block, no-phone, PDF bytes | **32 ✓** |
| `twaflow.js` (naya) | asli UI: dialog kholna → button click → **button wapas chalu**, progress strip, "Only PDF", toast duration, **DB data intact** | **24 ✓** |
| `twapdf.js` | purana WhatsApp+PDF suite (naye guard ke sath update) | PASS |
| `tpdf / tprintsize / tprintfix / tprintiframe / tinvoices / tquickpicks / tpriv / tpieces / tvendorinv / tposlip / tautofit / tprintpages / thealth / tsyncguard` | regression | sab green |

**Data safety:** is fix me `db.js`, storage keys aur Firebase/cloud layer ko haath nahi lagaya.
Test (`twaflow.js` case D) proof karta hai ke PDF bhejne ke baad order/customer ka
**total, due, items, rate** bilkul waisa hi rehta hai — sirf `whatsappLog` (audit) barhta hai.

### Client ke liye asaan alfaz
> "PDF ab kabhi atakti nahi. Agar phone/WhatsApp share nahi hota to PDF khud download ho jati hai
>  aur WhatsApp ka button screen par aa jata hai. Button hamesha wapas kaam karta hai."

---

## 22. ROOT CAUSE — "Customer ka phone number nahi hai" + PDF banti hi nahi thi (`?v=20261125.5` / sw `v69`)

**Client ki nayi screenshot** (`/uploads/image-21.png`, live site `modernlaundry.vercel.app`):
**Invoice PDF** dabate hi upar-right me do toast:
`Customer ka phone number nahi hai` aur `Phone number nahi hai` — PDF banti hi nahi,
progress "⏳ Shuru…" par ruk jata hai. Halanke order **INV-280 Shehroz Sab • 03102200230**
ka phone maujood tha.

### Asal wajah (1 line)
`db.js` me **`const DB = {…}`** hai — JavaScript me top-level `const` **`window` par nahi jata**.
`invoice-pdf.js` har jagah **`window.DB`** use karta tha → **`undefined`** → har dafa `TypeError`.

```js
const c = (window.DB && window.DB.get('customers', order.customerId)) || {};   // window.DB = undefined
if (!c.phone) return 'no-phone';            // ⬅ is liye GHALAT message
...
const built = buildInvoicePdf(order);       // andar bhi window.DB → PDF crash
```

Nateeja: phone **tha** magar code usay dhoond hi nahi pa raha tha.

### Fix
1. `db.js` ke aakhir me: **`window.DB = DB`** (ek hi jagah, koi logic change nahi).
   Isi tarah `app.js` me **`window.app = app`** — `guard.js` / `notifications.js` bhi `window.app`
   par bharosa karte the (security soft-lock aur auto badge refresh ke liye).
2. `invoice-pdf.js` ka har `window.DB` hata kar ek safe accessor **`DBref()`**
   (pehle lexical `DB`, warna `window.DB`) — purani/orange cache wale build par bhi kaam karega.
3. `sendInvoicePdfOnWhatsApp` me DB na milne par saaf message:
   *"App data load nahi hua — page refresh karein"* (chhupa hua crash nahi).

### Sab se ahem sabaq — test ka flaw
Pichla suite (`twhatsapppdf.js`) khud `window.DB = DB` **inject** kar deta tha —
is liye asli bug pakra nahi gaya. Naya **`tprodwiring.js`** ab `index.html` ke
**63 asli scripts, asli order me**, bina kuch inject kiye load karta hai aur check karta hai:
- har `window.X` jo app bina guard ke use karta hai — mojood hai ya nahi (Risk: ReferenceError)
- **window.DB / window.app / window.toast / MDC_PDF** ka mojood hona
- client ka asli case: **INV-280 Shehroz Sab → PDF WhatsApp** — phone mila? PDF bani? `wa.me` link?
- PDF menu (`openInvoicePdfMenu`) crash nahi karta
- data safety: total / due / items / rate / phone bilkul intact

Natija: **`tprodwiring.js` → 20 ✓** (naya), `twhatsapppdf` 32 ✓, `twaflow` 24 ✓, `twapdf` 23 ✓.

### Client ke liye
> "Yeh bug aap ke data ka masla nahi tha — app ka PDF module customer ko dhoond hi nahi raha tha.
>  Ab phone number theek milta hai, PDF banti hai aur WhatsApp chat khulti hai."

---

## 23. WhatsApp Direct Send — invoice PDF khud customer ke WhatsApp par (`?v=20261125.6` / sw `v70`)

**Client:** *"PDF pehle Downloads me jati hai, phir mujhe WhatsApp me attach karni parti hai —
kya khud us contact number par chali jaye?"*

**Jawab: haan — lekin sirfMeta ke WhatsApp Business Cloud API se.** Browser apni marzi se kisi ke
WhatsApp par file nahi bhej sakta (warna duniya bhar spam hota). Is liye app me naya module:

| File | Kya karta hai |
|---|---|
| `assets/js/wa-cloud.js` (naya) | PDF → Meta par upload → customer ko document/template message. Error handling + setup UI. |
| `assets/js/invoice-pdf.js` | `sendInvoicePdfOnWhatsApp()` me naya step: direct ON ho to **pehle seedha bhejne ki koshish**, warna purana manual raasta (kabhi dead-end nahi) |
| `assets/js/pages/settings.js` | Settings → 📱 WhatsApp me naya button **"📤 WhatsApp Direct Send — Setup / Test"** + live status |
| `assets/js/whatsapp.js` | naya result `sent-direct` → toast *"✅ Invoice PDF seedha customer ke WhatsApp par bhej di gayi"* |

### Flow (direct ON)
```
Invoice PDF banti hai (offline, jsPDF)
   → POST /{phoneId}/media          (PDF upload, multipart)
   → POST /{phoneId}/messages       type=document  (customer ne 24h me message kiya ho)
                                 ya type=template  header=DOCUMENT (24h se bahar)
   → order.whatsappLog += { channel: 'cloud-api' }
```
Koi download nahi, koi 📎 attach nahi — bas ek click.

### Client ko kya karna hoga (ek dafa, Meta par)
1. **Meta Business account** + business verification (shop ke naam par).
2. **WhatsApp Business number** — naya ya mojooda (us number ka normal WhatsApp app band ho jata hai).
3. **Phone Number ID + permanent token** (System User) → Settings me daalein.
4. **Template** (category *Utility*, header *DOCUMENT*, body me 4 variables: name / invoice / total / due) — approve hone me 1–2 din. *(Agar customer ne 24 ghante me message kiya ho to template ke baghair bhi chalta hai.)*
5. **Billing Hub** me card. Pakistan rate (Oct 2026): **utility ≈ $0.0150 ≈ Rs 4.2 per message** — sirf bhejne par. [1](https://usewhapi.com/whatsapp-api-pricing/pakistan/) [2](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)

### Safety (client ke "kuch toot na jaye" ke mutabiq)
- Config na ho / band ho / fail ho → **chup-chaap purana raasta** (download + WhatsApp) — app kabhi rukta nahi.
- Meta ka error **Roman Urdu** me saaf: token expire, ghalat Phone Number ID, 24-ghante window, template ghalat, number par WhatsApp nahi, test-number allow-list.
- **Token** sirf `Authorization` header me jata hai — URL me kabhi nahi, error message me mask hota hai, field `type=password`.
- CORS/network block ho jaye to bhi manual raasta chalta hai (browser se Meta ko direct call har network par possible nahi hoti).
- **Data safety:** sirf `settings.waCloud` (config) aur `orders.whatsappLog` (audit) likha jata hai — order/customer ka data nahi chhua jata.
- Bonus fix: `markSent()` purana (stale) `whatsappLog` array overwrite kar deta tha — ab fresh record se parhta hai, is liye cloud-api ki log entry zaya nahi hoti.

### Tests
`twacloud.js` (naya) — **48 ✓**: number formatting, document path, template path (header document + 4 body params), 6 tarah ke Meta errors, token leak, end-to-end button click, phone na ho, settings UI, data safety.
+ `tprodwiring` 20 ✓ · `twhatsapppdf` 32 ✓ · `twaflow` 24 ✓ · `twapdf` 23 ✓ · `tvendorinv` 32 ✓ · `tposlip` 30 ✓ · `tautofit` 37 ✓ · `tprintpages` 32 ✓ · `thealth` 17 ✓ · `tsyncguard` 14 ✓ · `tpieces` 35 ✓ · `tpdf` 24 ✓

### Client ke liye jawab
> "Ji haan — ab app khud invoice PDF customer ke WhatsApp par bhej sakti hai. Iske liye Meta
> (WhatsApp walon) par shop ka Business account banwana parta hai aur ek dafa lagta hai ~Rs 4.2
> per invoice. Setup maine app ke andar hi bana diya hai: Settings → 📱 WhatsApp → **Direct Send (Setup/Test)**.
> Jab tak setup na ho, purana tareeqa (download + WhatsApp) waise hi chalta rahega."

---

## 24. Share sheet — chat khule, PDF pehle se attached (`?v=20261125.7` / sw `v71`)

**Client:** *"Jab invoice PDF par click karein to WhatsApp Business ki chat window khule aur PDF
pehle se attached ho — sirf Send dabana pade."*

### Pehle sach
WhatsApp me **koi URL/link nahi** hai jo chat khol kar file pehle se attach kar de. `wa.me` sirf
*text* le jata hai — file nahi. Jo bhi tool "auto-attach" ka dawa karta hai, wo background me
WhatsApp Web automation ya unofficial API use karta hai (account ban ka khatra + data safety ka masla).

### Jo app me hai (sab se qareeb ka legal raasta)
| Raasta | Kya hota hai | Send kya dabana? |
|---|---|---|
| **Share sheet** (naya, ab PC par bhi) | OS ka share sheet → WhatsApp Business → chat → file **pehle se attached** | sirf **Send** |
| Direct send (Cloud API, §23) | PDF khud chali jati hai, koi window nahi | kuch nahi |
| Download + `wa.me` | PDF + chat khulti hai | 📎 + Send |

**Windows 10/11 / macOS:** WhatsApp Desktop install ho to share sheet me WhatsApp aata hai —
`Share` → WhatsApp → contact → Send. **Android/iOS:** share sheet → WhatsApp Business → chat → Send.

### Code change
- Pehle share sheet **sirf phone** par chalti thi (`handheld` check) — PC par seedha download ho jata tha.
  Ab PC par bhi try hoti hai; support na ho to **download fallback** khud chal jata hai.
- Chhota bug bhi theek hua: `navigator.canShare` mojood na ho to purana check **crash** kar sakta tha
  (short-circuit) — ab `try/catch` me safe hai.
- **Naya Settings toggle:** 📱 WhatsApp card me — *"📎 Share sheet se bhejein (chat + PDF pehle se attached)"*
  (ON default). OFF karne par purana raasta: PDF download + WhatsApp chat (📎 se attach).

### Tests
`twhatsapppdf.js` → **40 ✓** (3 naye: PC share sheet, share support na ho → download, OFF toggle)
+ `twacloud` 48 ✓ · `twaflow` 24 ✓ · `tprodwiring` 21 ✓ · `twapdf` 23 ✓ · `tvendorinv` 32 ✓ ·
`tposlip` 30 ✓ · `tautofit` 37 ✓ · `tprintpages` 32 ✓ · `thealth` 17 ✓ · `tsyncguard` 14 ✓ · `tpieces` 35 ✓ · `tpdf` 24 ✓

### Client ke liye
> "Chat window + PDF attached: **share sheet** wala raasta sab se qareeb hai — Windows/phone par
>  WhatsApp chunein, chat chunein, bas **Send**. Agar bilkul bina kisi click ke chahiye to
>  WhatsApp Cloud API (§23) — us me window hi nahi khulti, PDF khud chali jati hai."

---

## 25. Booking ke doran refresh — cart khatam nahi hota (`?v=20261125.8` / sw `v72`)

**Client (screenshot):** *"Order book karte waqt zyada waqt lagta hai — cloud se sync ki wajah se
page auto refresh hota hai aur saari booking wapas hat jati hai. Dobara booking karna mushkil hota hai."*

### Wajah (code se)
`cloudsync.js` me cloud se naya data aate hi `maybeRefreshPage()` chalta tha → `app.go('pos')` →
**POS ka `posState` (cart) memory me tha, is liye khaali ho jata tha.** Guard sirf "modal/typing" dekhta
tha; cart bhara hona guard me shumar nahi hota tha.

### Fix — 3 layer (defence in depth)
**1. Draft autosave (`assets/js/pos-draft.js`, naya)**
- cart, customer, discount, delivery charge, purana baqi, search — sab `localStorage` me (debounced 250ms).
- Page refresh / crash / power cut ke baad **waisa hi** wapas: toast *"💾 Pichli booking wapas mil gayi — 2 item, 3 qty"*.
- Cart header me chhota green chip: **"💾 Draft mehfooz"**.
- Booking mukammal → draft khud saaf. Cart clear → confirm poochta hai (galti se draft zaya na ho).

**2. Refresh guard (`cloudsync.js`)**
- `userIsBusyTyping()` ab yeh bhi dekhta hai: POS cart bhara hai / draft maujood hai / booking form khula hai.
- Aisa ho to **reload bilkul nahi hota** — sirf toast: *"☁️ Naya data aa gaya — aap ki booking safe hai, page refresh nahi hua"*.
- Cloud ka data background me merge ho chuka hota hai, agli navigation par naya data khud dikhta hai.

**3. `safeReload()` (naya)**
- Cloud ON / reconnect / Merge Now / Force Pull / wizard — ye 5 jagah `location.reload()` seedha chalta tha.
  Ab booking chal rahi ho to reload skip + toast *"💾 Aap ki booking draft me mehfooz hai"*.

### Chhoti magar ahem baatein
- Purana **rate barqarar**: restore ke waqt product ka naya rate nahi lagta — cashier ne jo rate dekha tha wohi bill hota hai.
- **Delete ho chuka product** cart se hata diya jata hai + warning toast (crash nahi).
- **Customer delete** ho gaya → walk-in par shift (crash nahi).
- **12 ghante** se purana draft ignore (kal ki adhoori booking aaj ghalti se na aa jaye).
- `posState` aur `window.posState` — top-level `let` window par nahi hota (wahi `window.DB` wala sabaq), is liye explicitly expose kiya.

### Data safety
Draft sirf `localStorage` (`mdc_pos_draft_v1`) me hai — **DB tables, orders, cloud data bilkul nahi chhuye**.
Test proof: `tposdraft.js` case I.

### Tests
`tposdraft.js` (naya) — **31 ✓**: autosave, refresh ke baad restore, khali cart, 12-ghante expiry,
delete product + rate lock, booking ke baad clear, guard, safeReload (busy → no reload / free → reload), data safety.
+ `tprodwiring` 24 ✓ · `twhatsapppdf` 40 ✓ · `twacloud` 48 ✓ · `twaflow` 24 ✓ · `twapdf` 23 ✓ · `tvendorinv` 32 ✓ ·
`tposlip` 30 ✓ · `tautofit` 37 ✓ · `tprintpages` 32 ✓ · `thealth` 17 ✓ · `tsyncguard` 14 ✓ · `tpieces` 35 ✓ · `tpdf` 24 ✓ · `tquickpicks` 29 ✓

### Client ke liye
> "Ab booking ke doran page apne aap refresh nahi hoga. Agar kabhi ho bhi jaye (bijli, browser band),
>  cart, customer, discount — sab wapas mil jayega. Neeche chhota '💾 Draft mehfooz' chip bhi dikhta hai."

---

## 26. Invoice quantity correction (`?v=20261125.9` / sw `v73`)

Client screenshot **INV-226**: Kurta 8 + Shalwar/Pajama 8 + Shirt 1 + Dress Pant 2 = **19 quantities**. Upar “PIECES 35” is liye tha ke invoice `DB.orderPieces()` laga raha tha: Kurta aur Shalwar ko 2 physical pieces/unit samajh kar 16+16+1+2 = 35. Client ne confirm kiya ke invoice par **19** chahiye.

- Customer copy, office copy (preview + print) aur downloadable/WhatsApp PDF: label **TOTAL QTY**, number `sum(item.qty)`.
- Default WhatsApp invoice text ka label bhi **Total Qty**; `{pcs}` variable ab printed invoice count se match karta hai (purane custom templates ko nahi badla).
- **Inventory/physical-piece calculation `DB.orderPieces()`, saved orders, product settings, cloud storage aur B2B challan untouched.** Kisi historical order ko edit nahi kiya.
- Test: `tinvoiceqty.js` actual `openInvoice()` render + PDF doc text; sample 35 physical vs 19 printed quantity, both copies. `tpieces.js` updated to distinguish invoice quantity from inventory physical pieces; print/PDF suites passed.

---

## 27. Client clarification: invoice par pehle wala physical PIECES count (`?v=20261125.10`, sw v74)

Client ne §26 ke baad clarify kiya: **“paile ki tharaan kr du”** — 2pc Suit ki ek booking quantity = **2 pieces**, Kurta Shalwar = **2 pieces**, 3pc Suit = **3 pieces**. Is liye §26 ka invoice-only `TOTAL QTY = sum(qty)` change **reverse** kiya. Customer copy, office copy, PDF aur default WhatsApp message phir **PIECES = sum(qty × pieces-per-unit)** dikhate hain. INV-226 screenshot ka 35 physical pieces is mapping ke mutabiq wapas aata hai (line-item 8+8+1+2 ko 19 units samajhna alag hisaab tha). Per-line Qty aur rate bilkul nahi badle.

`DB.orderPieces()` aur inventory, product definitions, stored orders, cloud schema untouched. Regression: `tinvoiceqty.js` actual invoice HTML/PDF dono copies, sample 2pc/3pc mapping; `tpieces.js`, `tpdf.js`, `tprintpages.js`, `twapdf.js`, `twhatsapppdf.js` pass.

---

## 28. WhatsApp greeting / repeated print / thermal customer ledger (`?v=20261125.11`, sw v75)

1. **WhatsApp:** "WhatsApp Status Templates > Pending" aur invoice WhatsApp ka message do alag settings se aata tha: status editor `whatsappStatusTemplates.pending` save karta tha, invoice WhatsApp purana `whatsappTemplate` ("Hello") uthata tha. Invoice WhatsApp ab saved Pending template **first** leta hai, fallback purana invoice template; PDF quick-send bhi Pending text se banta hai. Existing saved settings/custom templates ko migrate/overwrite nahi kiya. Status template ke placeholders normal invoice WhatsApp aur PDF quick-send mein replace hote hain.
2. **Invoice print:** `doPrint()` same waqt multiple requests ko ignore karta hai, dono buttons temporary disable; error/timeout par unlock. Thermal logo ke wait max 900ms, fetched image inline wait max 1200ms — timeout ke baad original image URL fallback rehta hai. Is se repeated queued dialogs kam hote hain; actual printer/Chrome dialog latency alag machine par verify karna zaroori hai.
3. **Payment Ledger:** customer "Full Ledger" modal mein **Print Ledger (Thermal)** button. Dedicated one-column receipt: shop, customer, phone, dates, invoice-wise bill/paid/running balance, billed/paid/outstanding total. 58/80mm existing printer setting via `printElement({docSheet:true})`. On-screen wide table unchanged; saved orders/payments/DB schema untouched.

Tests: `tclient3.js` (saved greeting priority, triple-click one print job, thermal ledger receipt & outstanding), `twaflow`, `twacloud`, `twhatsapppdf`, `tprintpages`, `tfitoffice`, `tinvoiceqty`, `tpdf` pass. Thermal printer ka physical test pending.

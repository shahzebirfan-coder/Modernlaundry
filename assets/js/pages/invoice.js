/* ===================== INVOICE / RECEIPT ===================== */
function openInvoice(orderId, autoPrint) {
  const o = DB.get('orders', orderId);
  if (!o) { toast('Order not found','error'); return; }
  const c = DB.get('customers', o.customerId) || { name:'Walk-in Customer' };
  const cashier = DB.get('users', o.cashierId) || { name:'-' };
  const s = DB.settings();
  const invoiceNo = DB.invoiceLabel(o);
  /* PIECES = qty × pcs per unit: 2pc Suit / Kurta Shalwar = 2, 3pc Suit = 3. */
  const totalPcs = (typeof DB.orderPieces === 'function')
    ? DB.orderPieces(o)
    : (o.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  /* Packaging labels — thermal printer par emoji dabba ban jata hai, is liye TEXT ONLY.
     Client: "Hanger, Fold ya Mix wagera show ho" — bara aur saaf. */
  const delTypeMap = {
    hanger: { icon: '', label: 'HANGER' },
    fold:   { icon: '', label: 'FOLD' },
    both:   { icon: '', label: 'MIXED' }
  };
  const delTypeInfo = delTypeMap[(o.deliveryType||'').toLowerCase()] || delTypeMap.hanger;

  const qrData = (s.baseUrl ? s.baseUrl.replace(/\/$/, '') + '/invoice/' : '') + o.id;
  const dualCopy = s.printDualCopy !== false;

  const customerSlip = buildCustomerSlip(o, c, cashier, s, invoiceNo, totalPcs, delTypeInfo);
  const officeSlip = dualCopy ? buildOfficeSlip(o, c, cashier, s, invoiceNo, totalPcs, delTypeInfo) : '';

  openModal(`
    <div class="no-print" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
      <h3>🧾 Invoice ${invoiceNo}</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm" id="photosBtn" title="Manage order photos (for disputes)">📷 Photos${(o.photos&&o.photos.length)?` (${o.photos.length})`:''}</button>
        ${c.phone ? `<button class="btn btn-success btn-sm" id="waBtn" title="Send invoice via WhatsApp">📱 WhatsApp</button>` : ''}
        ${DB.currentUser().role==='admin' ? `<button class="btn btn-secondary btn-sm" id="customizeInv">⚙️ Customize</button><button class="btn btn-warning btn-sm" id="editFromInv">✏️ Edit</button>`:''}
        <button class="btn btn-success btn-sm" id="pdfBtn" title="Invoice PDF — WhatsApp par bhejein">📄 PDF</button>
        <button class="btn btn-secondary btn-sm" id="printCustomerOnly" title="Print only customer copy">🖨️ Customer Only</button>
        <button class="btn btn-primary btn-sm" id="printBoth" title="Print customer + office copy together">🖨️🖨️ Print Both</button>
        <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
      </div>
    </div>
    <div class="no-print" style="font-size:11px;color:var(--text-soft);margin:-6px 0 10px;">
      Print dialog mein <b>Scale = Default (100%)</b> rakhein (Custom 65% mat karein) · <b>Margins = None/Minimum</b> · Paper = <b>80mm Roll</b>.
      Agar "More settings / See more" na khule: <b>Ctrl + Shift + P</b> dabayein.
    </div>

    ${dualCopy ? `
      <div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center;background:#f0f4ff;padding:14px;border-radius:10px;" class="no-print">
        <div style="flex:0 0 auto;">
          <div style="text-align:center;font-size:11px;font-weight:700;color:var(--text-soft);margin-bottom:6px;text-transform:uppercase;">📄 Customer Copy (Page 1)</div>
          ${customerSlip}
        </div>
        <div style="flex:0 0 auto;">
          <div style="text-align:center;font-size:11px;font-weight:700;color:var(--text-soft);margin-bottom:6px;text-transform:uppercase;">📋 Office Copy — Small (Page 2)</div>
          ${officeSlip}
        </div>
      </div>
    ` : `<div class="no-print" style="background:#f0f4ff;padding:14px;border-radius:10px;display:flex;justify-content:center;">${customerSlip}</div>`}

    <!-- Hidden print container -->
    <div id="printArea" class="print-only" style="display:none;">
      <div class="print-slip">${customerSlip}</div>
      ${dualCopy ? `<div class="print-page-break"></div><div class="print-slip">${officeSlip}</div>` : ''}
    </div>
  `, { large: true, onOpen(m) {
    drawInvoiceQRs(m, qrData || o.id, s);
    const editBtn = $('#editFromInv', m);
    if (editBtn) editBtn.onclick = () => { closeModal(); openEditInvoice(o.id); };
    const custBtn = $('#customizeInv', m);
    if (custBtn) custBtn.onclick = () => { closeModal(); openInvoiceCustomizer(orderId); };
    const recvBtn = m.querySelector('#recvFromInv');
    if (recvBtn) recvBtn.onclick = () => { closeModal(); setTimeout(() => openReceivePayment(orderId), 150); };
    const photosBtn = $('#photosBtn', m);
    if (photosBtn) photosBtn.onclick = () => { closeModal(); openOrderPhotos(o.id); };
    const waBtn = $('#waBtn', m);
    if (waBtn) waBtn.onclick = () => sendWhatsAppInvoice(o, c, s, invoiceNo, totalPcs, delTypeInfo);
    const pb = $('#pdfBtn', m);
    if (pb) pb.onclick = () => {
      if (window.openInvoicePdfMenu) window.openInvoicePdfMenu(o.id);
      else toast('PDF module load nahi hua — Ctrl+Shift+R dabayein', 'error');
    };
    $('#printCustomerOnly', m).onclick = () => doPrint(false);
    $('#printBoth', m).onclick = () => doPrint(dualCopy);
    if (autoPrint) setTimeout(() => doPrint(dualCopy), 300);
  }});
}

function drawInvoiceQRs(root, data, s) {
  if (s.invoiceShowQR === false) return;
  $$('.invQR', root).forEach(canvas => {
    try { QRCode.toCanvas(canvas, data, { scale: 2, border: 1 }); } catch(e){}
  });
}

let _invoicePrintBusy = false;
async function doPrint(includeOffice) {
  /* One click = one print job. Slow browser dialog must not queue 3–5 copies. */
  if (_invoicePrintBusy) { if (typeof toast === 'function') toast('Print pehle se tayyar ho raha hai — dobara click na karein', 'warning'); return; }
  _invoicePrintBusy = true;
  const buttons = ['printCustomerOnly', 'printBoth'].map(id => document.getElementById(id)).filter(Boolean);
  buttons.forEach(b => { b.disabled = true; });
  const unlock = () => { _invoicePrintBusy = false; buttons.forEach(b => { b.disabled = false; }); };
  const safety = setTimeout(unlock, 20000);
  try {
  // Find the print area in current modal
  const printArea = document.getElementById('printArea');
  if (!printArea) { alert('Print content not ready'); clearTimeout(safety); unlock(); return; }

  // Build temporary element with only what we want to print
  const wrap = document.createElement('div');
  wrap.id = 'printWrapper';
  // Clone first slip (customer copy)
  const slips = printArea.querySelectorAll('.print-slip');
  if (slips.length > 0) wrap.appendChild(slips[0].cloneNode(true));
  // Add office copy only if requested
  if (includeOffice && slips.length > 1) {
    const breakDiv = document.createElement('div');
    breakDiv.className = 'print-page-break';
    wrap.appendChild(breakDiv);
    wrap.appendChild(slips[1].cloneNode(true));
  }

  // Use universal printElement helper
  if (typeof printElement === 'function') {
    await printElement(wrap, { title: 'Invoice Print' });
  } else {
    alert('Print helper not loaded. Refresh page.');
  }
  } catch (e) { if (typeof toast === 'function') toast('Print tayyar nahi ho saka — dobara koshish karein', 'error'); }
  finally { clearTimeout(safety); /* dialog open hone ke baad bhi double-click na ho */
    setTimeout(unlock, 2500); }
}

/* ============================================================
   INVOICE LOGO — thermal safe
   ============================================================
   Thermal printers are 1-bit, so the raw colour logo is not used
   directly. If a processed (monochrome, inverted-if-dark, trimmed)
   version is ready it is printed at a real physical size in mm.
   Otherwise we fall back to the client's logo with safe CSS.
   ============================================================ */
let _invLogoPromise = null;   // guards against re-rendering in a loop

/* CelineSoft credit — invoice ke aakhir par (client ki requirement) */
function buildDeveloperCredit(s) {
  /* Thermal (1-bit) par dark background wala logo black dabba ban jata hai —
     is liye transparent/thermal-safe PNG use hoti hai (sirf safe logo art). */
  return `<div class="dev-credit" style="margin-top:8px;padding-top:6px;border-top:1px dashed #000;text-align:center;">
    <img class="dev-logo" src="assets/img/celinesoft-thermal.png" alt="CelineSoft"
         style="display:block;margin:0 auto 3px;width:58%;max-width:34mm;height:auto;"/>
    <div style="font-size:8px;font-weight:800;letter-spacing:.2px;line-height:1.35;color:#000;">
      Designed &amp; Developed by: <b>CelineSoft</b><br>
      Contact: <b>0302-8244803</b>
    </div>
  </div>`;
}

/* LOGO — client ki requirement: brand logo EVERY invoice par must hai.
   Agar custom logo na ho to bundled Modern Dry Cleaners logo use hota hai. */
function invoiceLogoSrc(s) {
  const custom = (s && s.logoImage) ? String(s.logoImage).trim() : '';
  if (custom && !/^assets\/img\/logo\.(png|jpe?g)$/i.test(custom)) return custom;
  return 'assets/img/brand-logo.png';       // bundled MDC lockup — hamesha mojood
}

function buildInvoiceLogo(s, width, fontSize) {
  /* logo hamesha — custom, warna bundled brand logo */
  if (!invoiceLogoSrc(s)) {
    return `<div style="text-align:center;font-size:${fontSize+18}px;font-weight:900;line-height:1.2;">${escapeHtml(s.shopName)}</div>`;
  }
  ensureThermalLogo();

  const isThermal = (s.invoicePaper !== 'laser');
  const mono = s.invoiceLogoMono !== false;

  // Physical size in mm (thermal) so the logo is the SAME size on every receipt
  // instead of stretching to the receipt width. cm/mm = dots ÷ 8 (203 dpi head).
  let info = null;
  if (typeof THERMAL !== 'undefined') {
    try { info = THERMAL.info(s); } catch (e) { info = null; }   // sync; warms cache if missing
  }

  const src = (mono && info) ? info.dataUrl : invoiceLogoSrc(s);

  // mm sizing keeps the print predictable; the processed bitmap is 1 dot = 1 printer dot.
  const wMm = info ? info.mm : null;
  const hMm = info ? info.mmH : null;

  /* Client: "logo big karo, bohat chota hai". Thermal logo ki mm width ab
     slip ki poori chaurai (72mm) tak — print CSS me sirf 40mm ka cap hai. */
  const printCap = Math.max(20, +s.invoiceLogoMaxMm || 45);
  const widthCss = (isThermal && wMm)
    ? `width:${wMm}mm;max-width:${wMm}mm;`
    : `max-width:${Math.min(200, width * 0.6)}px;`;
  const heightCss = (isThermal && hMm)
    ? `max-height:${Math.max(hMm, printCap)}mm;`
    : `max-height:${printCap}mm;`;

  return `<div class="inv-logo-wrap" style="text-align:center;margin:0 0 6px;">` +
         `<img class="inv-logo" src="${src}" alt="${escapeHtml(s.shopName)}" ` +
         `style="${widthCss}${heightCss}object-fit:contain;background:#fff;padding:0;` +
         `image-rendering:pixelated;filter:none;"/>` +
         `</div>`;
}


/* ============================================================
   THERMAL LOGO READINESS
   ============================================================
   The 1-bit logo is produced asynchronously (canvas work). The
   first receipt after login / after a settings change would
   otherwise print the raw colour logo, which is exactly what
   looks "big and bad" on thermal paper. This warms it once and
   repaints the open invoice preview when it is ready.
   ============================================================ */
function ensureThermalLogo() {
  if (window._thermalLogoReady || _invLogoPromise) return;
  if (typeof THERMAL === 'undefined') return;
  try {
    const s = DB.settings();
    if (s.invoiceLogoMono === false) { window._thermalLogoReady = true; return; }
    _invLogoPromise = THERMAL.prepare(s).then((res) => {
      _invLogoPromise = null;
      if (!res) return;
      window._thermalLogoReady = true;
      // Repaint the on-screen preview so it matches the paper exactly.
      const imgs = document.querySelectorAll('img.inv-logo');
      imgs.forEach(img => {
        const info = THERMAL.info(DB.settings());
        if (!info) return;
        img.src = info.dataUrl;
        img.style.width = info.mm + 'mm';
        img.style.maxWidth = info.mm + 'mm';
        img.style.maxHeight = info.mmH + 'mm';
        img.style.height = 'auto';
      });
    }).catch(() => { _invLogoPromise = null; });
  } catch (e) { _invLogoPromise = null; }
}

/* ============================================================
   CUSTOMER COPY (Page 1 — Full details)
   ============================================================ */
function buildCustomerSlip(o, c, cashier, s, invoiceNo, totalPcs, delTypeInfo) {
  const showLogo = s.invoiceShowLogo !== false;
  const showAddress = s.invoiceShowAddress !== false;
  const showPhone = s.invoiceShowPhone !== false;
  const showTagline = s.invoiceShowTagline !== false;
  const showCashier = s.invoiceShowCashier !== false;
  const showQR = s.invoiceShowQR !== false;
  const showDelType = s.invoiceShowDeliveryType !== false;
  const showItems = s.invoiceShowItemBreakdown !== false;
  const showPayMethod = s.invoiceShowPaymentMethod !== false;
  const showDiscount = s.invoiceShowDiscount !== false;
  const showNotes = s.invoiceShowNotes !== false;
  const showFooter = s.invoiceShowFooter !== false;
  const showEdited = s.invoiceShowEditedBadge !== false;
  const showQtyCircle = s.invoiceQtyCircle !== false;
  /* Terms client ki requirement: default ON (setting se band ki ja sakti hai) */
  const showTerms = s.invoiceShowTerms !== false;
  // Thermal sizing: 58mm rolls have far less room, so step the type down
  const narrow = (s.invoicePaper === '58');
  const fontSize = narrow
    ? Math.max(11, Math.min(20, (+s.invoiceFontSize || 13)))
    : Math.max(12, Math.min(24, (+s.invoiceFontSize || 13) + 2));
  const width = Math.max(280, Math.min(800, +s.invoiceWidth || 360));

  /* Invoice number / pieces / packaging ke liye bare font — email wale chhote fonts ki jagah */
  const invoiceNoSize = narrow ? Math.round(fontSize * 2.3) : Math.round(fontSize * 2.6);
  const piecesSize   = narrow ? Math.round(fontSize * 2.4) : Math.round(fontSize * 2.6);
  const packSize     = narrow ? Math.round(fontSize * 1.3) : Math.round(fontSize * 1.45);

  /* ITEM | QTY | AMOUNT — client: "item ke barabar qty ka column, phir amount".
     Rate qty ke neeche chhote mein (customer ko rate bhi pata rahe). */
  const itemsHtml = (o.items || []).map(it => `
    <tr>
      <td class="it-name" style="padding:4px 0;font-size:${fontSize}px;font-weight:bold;line-height:1.2;">${escapeHtml(it.name)} <span class="it-rate" style="font-size:${Math.max(8, fontSize-4)}px;font-weight:normal;white-space:nowrap;">@ ${fmtMoney(it.price)}</span></td>
      <td class="it-qty" style="text-align:center;padding:4px 2px;font-size:${fontSize+1}px;font-weight:900;">${it.qty}</td>
      <td class="it-amt" style="text-align:right;padding:4px 0;font-size:${fontSize+1}px;font-weight:bold;white-space:nowrap;">${fmtMoney(it.qty*it.price)}</td>
    </tr>
  `).join('');

  /* Client ki requirement: BRAND logo invoice par MUST hai — setting se band nahi hota */
  const logoBlock = buildInvoiceLogo(s, width, fontSize);

  const totalDisc = Math.max(0, Math.round(
    +(o.discount != null ? o.discount : ((o.manualDiscount||0) + (o.loyaltyDiscount||0))) || 0));
  /* DISCOUNT — client: "kitna discount dia hai, customer ko proper details mil jayein".
     Percent ho to % bhi, warna seedha amount. Label saaf "DISCOUNT". */
  const manualPct = (o.discountType === 'percent' && +o.discountValue > 0)
    ? +o.discountValue
    : (o.subtotal > 0 && o.manualDiscount > 0 ? Math.round((+o.manualDiscount / +o.subtotal) * 1000) / 10 : 0);
  const loyaltyPct = +(o.loyaltyPercent || 0);
  const discountLines = (showDiscount && totalDisc > 0) ? `
    ${o.manualDiscount>0 ? `<tr class="disc-row"><td style="padding:6px 0;font-size:${fontSize+1}px;font-weight:900;color:#000;">DISCOUNT${manualPct ? ` <span style="font-size:${fontSize-2}px;font-weight:800;">(${manualPct}% off)</span>` : ''}</td><td style="text-align:right;padding:6px 0;font-size:${fontSize+2}px;font-weight:900;color:#000;white-space:nowrap;">− ${fmtMoney(o.manualDiscount)}</td></tr>` : ''}
    ${o.loyaltyDiscount>0 ? `<tr class="disc-row"><td style="padding:6px 0;font-size:${fontSize+1}px;font-weight:900;color:#000;">LOYALTY DISCOUNT${loyaltyPct ? ` <span style="font-size:${fontSize-2}px;font-weight:800;">(${loyaltyPct}%)</span>` : ''}</td><td style="text-align:right;padding:6px 0;font-size:${fontSize+2}px;font-weight:900;color:#000;white-space:nowrap;">− ${fmtMoney(o.loyaltyDiscount)}</td></tr>` : ''}
    ${(!o.manualDiscount && !o.loyaltyDiscount) ? `<tr class="disc-row"><td style="padding:6px 0;font-size:${fontSize+1}px;font-weight:900;color:#000;">DISCOUNT</td><td style="text-align:right;padding:6px 0;font-size:${fontSize+2}px;font-weight:900;color:#000;white-space:nowrap;">− ${fmtMoney(totalDisc)}</td></tr>` : ''}
  ` : '';

  /* Pickup & delivery charges — always printed AFTER the discount, so the
     customer can see it was never part of the discounted amount. */
  const charge = Math.max(0, Math.round(+(o.deliveryCharge != null ? o.deliveryCharge : o.deliveryFee) || 0));
  const chargeName = o.deliveryChargeLabel
    || (typeof DB !== 'undefined' && DB.deliveryChargeLabel ? DB.deliveryChargeLabel() : 'Delivery Charges');
  const chargeLine = (fs) => charge > 0
    ? `<tr><td style="padding:6px 0;font-size:${fs+1}px;font-weight:900;color:#000;word-break:break-word;">${escapeHtml(chargeName)}</td><td style="text-align:right;padding:6px 0;font-size:${fs+1}px;font-weight:900;color:#000;white-space:nowrap;">+ ${fmtMoney(charge)}</td></tr>`
    : '';

  return `
    <div class="invoice-page invoice-customer" style="max-width:100%;font-size:${fontSize}px;background:#fff;padding:10px;">
      ${logoBlock}
      <div class="inv-head" style="text-align:center;font-size:${Math.max(9, fontSize-3)}px;margin-bottom:5px;line-height:1.22;">
        ${showTagline && s.tagline ? '<b>'+escapeHtml(s.tagline)+'</b><br>':''}
        ${showAddress && s.address ? escapeHtml(s.address)+'<br>':''}
        ${showPhone && s.phone ? escapeHtml(s.phone):''}
      </div>
      
      <!-- INVOICE NO. — BARA, BOLD, CENTER + copy ka label isi box me (jagah bachti hai) -->
      <div class="inv-no-box" style="border:3px solid #000;border-radius:10px;padding:3px 6px 6px;margin:4px 0 6px;text-align:center;background:#fff;">
        <div style="font-size:${Math.max(9, fontSize-3)}px;font-weight:900;letter-spacing:1.2px;line-height:1.2;border-bottom:2px dashed #000;padding-bottom:2px;margin-bottom:2px;">★ CUSTOMER COPY ★</div>
        <div style="font-size:${Math.max(9, fontSize-3)}px;font-weight:900;letter-spacing:2px;line-height:1.2;">INVOICE NO.</div>
        <div class="nw inv-big-no" style="font-size:${invoiceNoSize}px;font-weight:900;line-height:1.05;letter-spacing:1px;white-space:nowrap;">${invoiceNo}</div>
      </div>

      <!-- PIECES + PACKAGING — dono bare aur saaf -->
      <div style="display:flex;gap:8px;margin-bottom:8px;">
        ${showQtyCircle ? `
          <div style="flex:1;border:3px solid #000;border-radius:10px;padding:2px 0 4px;text-align:center;background:#fff;">
            <div style="font-size:${Math.max(8, fontSize-3)}px;font-weight:900;letter-spacing:1px;">PIECES</div>
            <div style="font-size:${piecesSize}px;font-weight:900;line-height:1.05;">${totalPcs}</div>
          </div>
        ` : ''}
        ${showDelType ? `
          <div style="flex:1.2;border:3px solid #000;border-radius:10px;padding:2px 2px 4px;text-align:center;background:#fff;">
            <div style="font-size:${Math.max(8, fontSize-3)}px;font-weight:900;letter-spacing:1px;">PACKAGING</div>
            <div style="font-size:${packSize}px;font-weight:900;line-height:1.15;white-space:nowrap;">${delTypeInfo.label}</div>
          </div>
        ` : ''}
      </div>

      <!-- BOOKING / DELIVERY / CUSTOMER — saaf do-column rows (client: "kareeb kareeb
           showing, thora adjust karo") -->
      <table class="kv" style="font-size:${fontSize}px;width:100%;border-collapse:collapse;margin-bottom:9px;table-layout:fixed;line-height:1.4;">
        <colgroup><col style="width:46%"><col style="width:54%"></colgroup>
        <tr><td class="kv-l" style="padding:5px 0;border-top:1px dashed #000;font-weight:bold;">Booking Date</td><td class="kv-v nw" style="text-align:right;padding:5px 0;border-top:1px dashed #000;">${fmtDate(o.createdAt)}</td></tr>
        ${o.deliveryDate? `<tr><td class="kv-l" style="padding:5px 0;border-top:1px dashed #000;font-weight:bold;">Delivery Date</td><td class="kv-v nw" style="text-align:right;padding:5px 0;border-top:1px dashed #000;"><b>${escapeHtml(o.deliveryDate)}</b></td></tr>`:''}
        ${showCashier ? `<tr><td class="kv-l" style="padding:5px 0;border-top:1px dashed #000;font-weight:bold;">Cashier</td><td class="kv-v" style="text-align:right;padding:5px 0;border-top:1px dashed #000;">${escapeHtml(cashier.name)}</td></tr>`:''}
        <tr><td class="kv-l" style="padding:5px 0;border-top:1px dashed #000;font-size:${fontSize+1}px;font-weight:900;">Customer</td><td class="kv-v" style="text-align:right;padding:5px 0;border-top:1px dashed #000;font-size:${fontSize+2}px;font-weight:900;">${escapeHtml(c.name)}</td></tr>
        ${c.phone? `<tr><td class="kv-l" style="padding:5px 0;border-top:1px dashed #000;font-size:${fontSize+1}px;font-weight:900;">Phone</td><td class="kv-v nw" style="text-align:right;padding:5px 0;border-top:1px dashed #000;font-size:${fontSize+2}px;font-weight:900;">${escapeHtml(c.phone)}</td></tr>`:''}
      </table>

      ${showItems ? `
        <table class="items-tbl" style="font-size:${fontSize+1}px;width:100%;border-collapse:collapse;margin-bottom:10px;line-height:1.35;table-layout:fixed;">
          <colgroup><col style="width:52%"><col style="width:16%"><col style="width:32%"></colgroup>
          <tr style="border-top:2px solid #000;border-bottom:2px solid #000;">
            <td style="padding:5px 0;font-weight:900;font-size:${fontSize}px;">ITEM</td>
            <td style="text-align:center;padding:5px 2px;font-weight:900;font-size:${fontSize}px;">QTY</td>
            <td style="text-align:right;padding:5px 0;font-weight:900;font-size:${fontSize}px;">AMOUNT</td>
          </tr>
          ${itemsHtml}
        </table>
      ` : ''}

      <table style="font-size:${fontSize+2}px;width:100%;border-collapse:collapse;line-height:1.5;">
        <tr style="border-top:2px solid #000;"><td style="padding:6px 0;font-weight:bold;">Gross Total</td><td style="text-align:right;padding:6px 0;font-weight:bold;font-size:${fontSize+3}px;">${fmtMoney(o.subtotal)}</td></tr>
        ${discountLines}
        ${+(o.prevBalance||0) > 0 ? `<tr><td style="padding:6px 0;font-weight:bold;">Purana Baqi <span style="font-weight:400;font-size:${fontSize-1}px;">(prev. balance)</span></td><td style="text-align:right;padding:6px 0;font-weight:bold;">+ ${fmtMoney(o.prevBalance)}</td></tr>` : ''}
        ${o.tax>0?`<tr><td style="padding:6px 0;">Tax</td><td style="text-align:right;padding:6px 0;">${fmtMoney(o.tax)}</td></tr>`:''}
        ${chargeLine(fontSize)}
        ${(totalDisc>0 || charge > 0)?`<tr class="net-row" style="border-top:2px solid #000;"><td style="padding:6px 0;font-weight:900;font-size:${fontSize+3}px;">NET TOTAL</td><td style="text-align:right;padding:6px 0;font-weight:900;font-size:${fontSize+5}px;white-space:nowrap;">${fmtMoney(o.total)}</td></tr>`:''}
        <tr><td style="padding:6px 0;">Paid</td><td style="text-align:right;padding:6px 0;">${fmtMoney(o.paid)}</td></tr>
        ${o.due>0?`<tr><td style="padding:6px 0;font-size:${fontSize+4}px;font-weight:900;"><b class="nw" style="color:#000;">Payment Due</b></td><td style="text-align:right;padding:6px 0;font-size:${fontSize+4}px;"><b style="color:#000;font-weight:900;">${fmtMoney(o.due)}</b></td></tr>`:''}
        ${o.due==0 && totalDisc==0?`<tr><td style="padding:8px 0;font-size:${fontSize+4}px;font-weight:900;"><b class="nw" style="color:#000;">Payment</b></td><td style="text-align:right;padding:8px 0;font-size:${fontSize+4}px;"><b style="color:#000;font-weight:900;">${fmtMoney(o.total)}</b></td></tr>`:''}
      </table>

      ${showNotes && o.notes?`<div style="font-size:${fontSize}px;font-weight:bold;margin-top:16px;padding:8px;border:2px dashed #000;">📝 ${escapeHtml(o.notes)}</div>`:''}
      ${showTerms && s.invoiceTerms ? (() => {
        const raw = String(s.invoiceTerms).trim();
        const lines = raw.split('\n').map(x => x.trim()).filter(Boolean);
        const isList = lines.some(l => /^\d+[.)]\s/.test(l));
        if (!isList) {
          return `<div style="font-size:${fontSize-1}px;text-align:center;margin-top:14px;padding-top:10px;border-top:2px dashed #000;font-weight:bold;white-space:pre-wrap;">${escapeHtml(raw)}</div>`;
        }
        const head = lines.find(l => !/^\d+[.)]\s/.test(l)) || 'TERMS & CONDITIONS';
        const items = lines.filter(l => /^\d+[.)]\s/.test(l));
        return `<div class="inv-terms" style="margin-top:10px;padding-top:7px;border-top:2px dashed #000;">
          <div class="inv-terms-head" style="text-align:center;font-weight:900;font-size:${fontSize}px;letter-spacing:.6px;margin-bottom:4px;">${escapeHtml(head)}</div>
          <div class="inv-terms-body" style="font-size:${Math.max(7, fontSize-2)}px;line-height:1.42;">
            ${items.map(t => `<div style="margin-bottom:2.5px;"><b>${escapeHtml(t.match(/^\d+/)[0])}.</b> ${escapeHtml(t.replace(/^\d+[.)]\s*/, ''))}</div>`).join('')}
          </div>
        </div>`;
      })() : ''}
      
      ${showQR ? `<div style="text-align:center;margin-top:20px;"><canvas class="invQR"></canvas></div>` : ''}
            ${s.shopTimingText ? `<div class="block-wide inv-timings" style="text-align:center;font-size:${Math.max(7, fontSize-3)}px;font-weight:700;margin-top:8px;padding-top:6px;border-top:1px dashed #000;white-space:pre-wrap;line-height:1.3;">${escapeHtml(s.shopTimingText)}</div>` : ''}
      ${showFooter ? `<div class="inv-footer" style="text-align:center;font-size:${fontSize}px;font-weight:900;margin-top:8px;">${escapeHtml(s.invoiceFooter || '')}</div>` : ''}
      ${buildDeveloperCredit(s)}
    </div>
  `;
}
/* ============================================================
   OFFICE COPY (Page 2 — Compact, paper-saving)
   ============================================================ */
function buildOfficeSlip(o, c, cashier, s, invoiceNo, totalPcs, delTypeInfo) {
  /* OFFICE COPY — apni ALAG page par (customer copy se poori tarah juda).
     Bara saaf format: shop ka record, items, amounts, purana baqi, credit. */
  const fontSize = Math.max(11, Math.min(18, (+s.officeCopyFontSize || 11) + 3));

  const charge = Math.max(0, Math.round(+(o.deliveryCharge != null ? o.deliveryCharge : o.deliveryFee) || 0));
  const chargeName = o.deliveryChargeLabel
    || (typeof DB !== 'undefined' && DB.deliveryChargeLabel ? DB.deliveryChargeLabel() : 'Delivery Charges');
  const disc = (o.discount || ((o.manualDiscount || 0) + (o.loyaltyDiscount || 0))) || 0;
  const prevBal = Math.max(0, +(o.prevBalance || 0));
  const thermalInfo = (typeof THERMAL !== 'undefined' && THERMAL.info) ? (() => { try { return THERMAL.info(s); } catch (e) { return null; } })() : null;
  const logoSrc = (thermalInfo && s.invoiceLogoMono !== false) ? thermalInfo.dataUrl : invoiceLogoSrc(s);

  const kv = (k, v, big, nowrap) => `<tr>
      <td style="border:1px solid #000;padding:6px 8px;font-weight:800;font-size:${fontSize - 1}px;">${k}</td>
      <td class="${nowrap ? 'nw' : ''}" style="border:1px solid #000;padding:6px 8px;${big ? `font-size:${fontSize + 1}px;font-weight:900;` : ''}">${v}</td>
    </tr>`;

  return `
    <div class="invoice-page invoice-office" style="max-width:100%;font-size:${fontSize}px;padding:10px;background:#fff;">
      <div style="text-align:center;margin-bottom:6px;">
        <img class="inv-logo inv-logo-office" src="${logoSrc}" alt="${escapeHtml(s.shopName)}"
             style="max-width:${thermalInfo ? Math.round(thermalInfo.mm * 0.75 * 10) / 10 + 'mm' : '130px'};max-height:${thermalInfo ? Math.round(thermalInfo.mmH * 0.75 * 10) / 10 + 'mm' : '90px'};height:auto;object-fit:contain;background:#fff;display:block;margin:0 auto;"/>
      </div>
      <div style="text-align:center;font-weight:900;font-size:${fontSize + 8}px;line-height:1.2;color:#000;">${escapeHtml(s.shopName)}</div>
      ${s.phone || s.address ? `<div style="text-align:center;font-size:${fontSize - 1}px;color:#000;">${escapeHtml(s.phone || '')}${s.phone && s.address ? ' · ' : ''}${escapeHtml(s.address || '')}</div>` : ''}

      <div style="text-align:center;font-weight:900;font-size:${fontSize + 2}px;margin:8px 0;padding:5px 0;border-top:2px solid #000;border-bottom:2px solid #000;color:#000;letter-spacing:1px;">
        OFFICE COPY
      </div>

      <div style="border:3px solid #000;border-radius:8px;padding:5px 6px 7px;text-align:center;margin-bottom:8px;">
        <div style="font-size:${Math.max(9, fontSize-2)}px;font-weight:900;letter-spacing:2px;">INVOICE NO.</div>
        <div class="nw" style="font-size:${Math.round(fontSize * 2.2)}px;font-weight:900;line-height:1.05;white-space:nowrap;">${invoiceNo}</div>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:8px;text-align:center;">
        <div style="flex:1;border:2px solid #000;border-radius:8px;padding:3px 0 5px;">
          <div style="font-size:${Math.max(8, fontSize-3)}px;font-weight:900;">PIECES</div>
          <div style="font-size:${Math.round(fontSize * 1.9)}px;font-weight:900;line-height:1.05;">${totalPcs}</div>
        </div>
        <div style="flex:1.2;border:2px solid #000;border-radius:8px;padding:3px 2px 5px;">
          <div style="font-size:${Math.max(8, fontSize-3)}px;font-weight:900;">PACKAGING</div>
          <div style="font-size:${Math.round(fontSize * 1.2)}px;font-weight:900;white-space:nowrap;">${delTypeInfo.label}</div>
        </div>
      </div>

      <table class="kv" style="width:100%;border-collapse:collapse;margin-bottom:10px;">
        ${kv('Booked', fmtDate(o.createdAt), false, true)}
        ${o.deliveryDate ? kv('Delivery', `<b>${escapeHtml(o.deliveryDate)}</b>`, false, true) : ''}
        ${kv('Customer', `<b>${escapeHtml(c.name || 'Walk-in')}</b>`, true)}
        ${c.phone ? kv('Phone', `<b>${escapeHtml(c.phone)}</b>`, false, true) : ''}
        ${kv('Cashier', escapeHtml(cashier.name))}
      </table>

      <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
        <tr style="border-top:2px solid #000;border-bottom:2px solid #000;">
          <td style="padding:6px 0;font-weight:900;font-size:${fontSize + 1}px;">ITEMS</td>
          <td style="text-align:right;padding:6px 0;font-weight:900;font-size:${fontSize + 1}px;">AMOUNT</td>
        </tr>
        ${(o.items || []).map(it => `<tr>
          <td style="padding:5px 0;font-weight:700;">${escapeHtml(it.name)}
            <span style="font-weight:400;font-size:${fontSize - 1}px;">(${it.qty} × ${fmtMoney(it.price)})</span></td>
          <td style="text-align:right;padding:5px 0;font-weight:800;">${fmtMoney(it.qty * it.price)}</td>
        </tr>`).join('')}
      </table>

      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:5px 0;font-weight:800;">Gross Total</td><td style="text-align:right;padding:5px 0;font-weight:800;">${fmtMoney(o.subtotal)}</td></tr>
        ${disc > 0 ? `<tr><td style="padding:5px 0;font-weight:800;">Discount</td><td style="text-align:right;padding:5px 0;font-weight:800;">− ${fmtMoney(disc)}</td></tr>` : ''}
        ${prevBal > 0 ? `<tr><td style="padding:5px 0;font-weight:800;">Purana Baqi (previous)</td><td style="text-align:right;padding:5px 0;font-weight:800;">+ ${fmtMoney(prevBal)}</td></tr>` : ''}
        ${charge > 0 ? `<tr><td style="padding:5px 0;font-weight:800;">${escapeHtml(chargeName)}</td><td style="text-align:right;padding:5px 0;font-weight:800;">+ ${fmtMoney(charge)}</td></tr>` : ''}
        <tr style="border-top:2px solid #000;">
          <td style="padding:7px 0;font-weight:900;font-size:${fontSize + 3}px;">NET TOTAL</td>
          <td style="text-align:right;padding:7px 0;font-weight:900;font-size:${fontSize + 3}px;">${fmtMoney(o.total)}</td>
        </tr>
        <tr><td style="padding:5px 0;font-weight:800;">Paid</td><td style="text-align:right;padding:5px 0;font-weight:800;">${fmtMoney(o.paid)}</td></tr>
        ${(o.due || 0) > 0 ? `<tr><td style="padding:6px 0;font-weight:900;font-size:${fontSize + 2}px;">DUE</td><td style="text-align:right;padding:6px 0;font-weight:900;font-size:${fontSize + 2}px;">${fmtMoney(o.due)}</td></tr>` : ''}
      </table>

      ${s.invoiceShowQR !== false ? `<div style="text-align:center;margin-top:10px;"><canvas class="invQR" style="max-width:80px;"></canvas></div>` : ''}

      ${buildDeveloperCredit(s)}
    </div>
  `;
}

/* ============================================================
   WHATSAPP INVOICE
   ============================================================ */
function sendWhatsAppInvoice(o, c, s, invoiceNo, totalPcs, delTypeInfo) {
  if (!c.phone) { toast('Customer phone number missing', 'error'); return; }

  // Clean phone: digits only, with country code
  let phone = c.phone.replace(/[^\d+]/g, '');
  if (phone.startsWith('+')) phone = phone.substring(1);
  // PK pattern: 03XXXXXXXXX (11 digits) -> 923XXXXXXXXX
  if (phone.startsWith('0') && phone.length === 11) phone = '92' + phone.substring(1);

  const itemsText = (o.items || [])
    .map(it => `• ${it.name} × ${it.qty} = ${fmtMoney(it.qty * it.price)}`)
    .join('\n');

  const _dc = Math.max(0, Math.round(+(o.deliveryCharge != null ? o.deliveryCharge : o.deliveryFee) || 0));
  const template = (s.whatsappStatusTemplates && s.whatsappStatusTemplates.pending) || s.whatsappTemplate || `Hello {name}, thank you for your order at {shop}!

Invoice: {invoice}
Total Pcs: {pcs}
Amount: {total}{charge_line}
Paid: {paid}
Due: {due}
Delivery: {delivery} ({type})

{footer}`;

  const vars = {
    '{name}':     c.name,
    '{shop}':     s.shopName,
    '{invoice}':  invoiceNo,
    '{pcs}':      totalPcs,
    '{items}':    itemsText,
    '{subtotal}': fmtMoney(o.subtotal),
    '{discount}': fmtMoney(o.discount || 0),
    '{delivery_charge}': fmtMoney(_dc),
    '{charge_line}': _dc > 0 ? '\n🚚 ' + (o.deliveryChargeLabel || DB.deliveryChargeLabel()) + ': +' + fmtMoney(_dc) : '',
    '{total}':    fmtMoney(o.total),
    '{paid}':     fmtMoney(o.paid),
    '{due}':      fmtMoney(o.due),
    '{delivery}': o.deliveryDate || '-',
    '{type}':     delTypeInfo.label,
    '{phone}':    s.phone || '',
    '{address}':  s.address || '',
    '{footer}':   s.invoiceFooter || 'Thank You!'
  };

  let msg = template;
  Object.entries(vars).forEach(([k,v]) => { msg = msg.split(k).join(v); });

  // Open preview dialog so user can edit before sending
  openModal(`
    <h3>📱 Send Invoice via WhatsApp</h3>
    <p class="sub">Sending to: <b>${escapeHtml(c.name)}</b> (${escapeHtml(c.phone)}) → WhatsApp: <code>+${phone}</code></p>
    <div class="field">
      <label>Message Preview (you can edit before sending)</label>
      <textarea id="waMsg" rows="14" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:8px;font-family:inherit;font-size:13px;">${escapeHtml(msg)}</textarea>
    </div>
    <div style="background:var(--surface-alt);padding:10px;border-radius:8px;font-size:12px;color:var(--text-soft);margin-bottom:14px;">
      💡 <b>Send</b> dabane par WhatsApp khulega, message pehle se bhara hua — sirf send dabana hai.
      <br>📄 <b>PDF bhejna hai?</b> Invoice screen par <b>📄 PDF</b> button dabayein (phone par seedha WhatsApp share, PC par download).
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-secondary" id="copyBtn">📋 Copy Text</button>
      <button class="btn btn-success" id="sendBtn">📱 Open WhatsApp</button>
    </div>
  `, { large: true, onOpen(m) {
    $('#copyBtn', m).onclick = () => {
      const text = $('#waMsg', m).value;
      navigator.clipboard.writeText(text).then(() => toast('Message copied to clipboard','success'));
    };
    $('#sendBtn', m).onclick = () => {
      const text = $('#waMsg', m).value;
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
      window.open(url, '_blank');
      toast('Opening WhatsApp...', 'success');
      closeModal();
    };
  }});
}

/* ============================================================
   INVOICE CUSTOMIZER (admin)
   ============================================================ */
function openInvoiceCustomizer(reopenOrderId) {
  const s = DB.settings();
  if (typeof THERMAL !== 'undefined') { try { THERMAL.clearCache(); } catch (e) {} }
  window._thermalLogoReady = false;
  _invLogoPromise = null;
  const html = `
    <h3>⚙️ Customize Invoice</h3>
    <p class="sub">Control what's printed for customer copy & office copy.</p>

    <div class="form-row">
      <div class="field">
        <label>Customer Copy Font Size (px)</label>
        <input type="number" id="cfFont" value="${s.invoiceFontSize||13}" min="10" max="20"/>
      </div>
      <div class="field">
        <label>Customer Copy Width (px)</label>
        <select id="cfWidth">
          <option value="280" ${s.invoiceWidth==280?'selected':''}>280 — Thermal 58mm</option>
          <option value="360" ${(!s.invoiceWidth||s.invoiceWidth==360)?'selected':''}>360 — Thermal 80mm (default)</option>
          <option value="420" ${s.invoiceWidth==420?'selected':''}>420 — A6 paper</option>
          <option value="560" ${s.invoiceWidth==560?'selected':''}>560 — A5 paper</option>
          <option value="720" ${s.invoiceWidth==720?'selected':''}>720 — A4 paper</option>
        </select>
      </div>
    </div>

    <div class="card" style="padding:14px;margin-bottom:14px;background:var(--surface-alt);border:1px solid var(--border);">
      <div style="font-weight:700;margin-bottom:10px;">🖨️ Brand Logo on Invoice (Thermal)</div>
      <div class="form-row">
        <div class="field">
          <label>Printer Paper Width</label>
          <select id="cfPaper">
            <option value="58" ${s.invoicePaper==='58'?'selected':''}>58mm — small receipt</option>
            <option value="80" ${(!s.invoicePaper||s.invoicePaper==='80')?'selected':''}>80mm — standard (default)</option>
          </select>
          <small style="color:var(--text-soft);">58mm ≈ 48mm printable · 80mm ≈ 72mm printable</small>
        </div>
        <div class="field">
          <label>Page Margin (mm)</label>
          <select id="cfMargin">
            <option value="0" ${s.invoiceMarginMm==0?'selected':''}>0mm — edge to edge</option>
            <option value="2" ${(s.invoiceMarginMm==null||s.invoiceMarginMm==2)?'selected':''}>2mm — recommended</option>
            <option value="4" ${s.invoiceMarginMm==4?'selected':''}>4mm — safer for cheap printers</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label>Logo Width on Paper</label>
          <select id="cfLogoSize">
            <option value="40" ${s.invoiceLogoSize==40?'selected':''}>Small (40%)</option>
            <option value="55" ${s.invoiceLogoSize==55?'selected':''}>Compact (55%)</option>
            <option value="70" ${(!s.invoiceLogoSize||s.invoiceLogoSize==70)?'selected':''}>70% — recommended (default)</option>
            <option value="85" ${s.invoiceLogoSize==85?'selected':''}>Large (85%)</option>
            <option value="100" ${s.invoiceLogoSize==100?'selected':''}>Full width (100%)</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label>Max Logo Height on Paper</label>
          <select id="cfLogoH">
            <option value="14" ${s.invoiceLogoMaxMm==14?'selected':''}>14mm — very compact</option>
            <option value="20" ${(!s.invoiceLogoMaxMm||s.invoiceLogoMaxMm==20)?'selected':''}>20mm — recommended (default)</option>
            <option value="26" ${s.invoiceLogoMaxMm==26?'selected':''}>26mm — tall</option>
            <option value="32" ${s.invoiceLogoMaxMm==32?'selected':''}>32mm — poster style</option>
          </select>
          <small style="color:var(--text-soft);">Stops the logo from eating half the receipt.</small>
        </div>
        <div class="field">
          <label>Print Darkness (1-bit cut-off)</label>
          <select id="cfLogoThr">
            <option value="170" ${s.invoiceLogoThreshold==170?'selected':''}>Lighter — thin logo</option>
            <option value="185" ${(!s.invoiceLogoThreshold||s.invoiceLogoThreshold==185)?'selected':''}>Standard — recommended</option>
            <option value="200" ${s.invoiceLogoThreshold==200?'selected':''}>Bolder — faded printheads</option>
          </select>
          <small style="color:var(--text-soft);">Raise it if the logo prints too light / patchy.</small>
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;margin-top:4px;">
        <input type="checkbox" id="cfLogoMono" ${s.invoiceLogoMono!==false?'checked':''}/>
        <span><b>Thermal-optimise the logo</b>
          <small style="display:block;color:var(--text-soft);font-weight:400;margin-top:2px;">
            Converts to pure black &amp; white, flattens transparency to white, and auto-inverts dark logos so they never print as a black block.
          </small>
        </span>
      </label>
      <div id="logoPreviewBox" style="margin-top:12px;text-align:center;background:#fff;border:1px dashed var(--border);border-radius:8px;padding:10px;">
        <div style="font-size:11px;color:var(--text-soft);margin-bottom:8px;">Preview — exactly what the thermal head will burn</div>
        <div id="logoPreviewInner" style="min-height:40px;">…</div>
        <div id="logoPreviewMeta" style="font-size:11px;color:var(--text-soft);margin-top:8px;"></div>
      </div>
    </div>

    <div style="background:#fffbe6;border:1px solid #f59e0b;border-radius:10px;padding:14px;margin-bottom:14px;">
      <div style="font-weight:700;margin-bottom:10px;">📋 Office Copy (Small slip for paper saving)</div>
      <label style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
        <input type="checkbox" id="cfDual" ${s.printDualCopy!==false?'checked':''}/>
        <b>Always print Customer + Office copy together</b>
      </label>
      <div class="form-row">
        <div class="field" style="margin:0;">
          <label>Office Copy Width (px)</label>
          <input type="number" id="cfOffW" value="${s.officeCopyWidth||280}" min="220" max="400"/>
        </div>
        <div class="field" style="margin:0;">
          <label>Office Copy Font Size (px)</label>
          <input type="number" id="cfOffF" value="${s.officeCopyFontSize||11}" min="9" max="14"/>
        </div>
      </div>
    </div>

    <div style="background:var(--surface-alt);border-radius:10px;padding:14px;margin-bottom:14px;">
      <div style="font-weight:700;margin-bottom:10px;">👁️ What to Show on Customer Copy</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;font-size:13px;">
        ${invToggle('invoiceQtyCircle', '🔵 Big Quantity Circle', s.invoiceQtyCircle)}
        ${invToggle('invoiceShowDeliveryType', '📦 Hanger/Fold Type', s.invoiceShowDeliveryType)}
        ${invToggle('invoiceShowLogo', '🏷️ Shop Logo', s.invoiceShowLogo)}
        ${invToggle('invoiceShowTagline', '📝 Shop Tagline', s.invoiceShowTagline)}
        ${invToggle('invoiceShowAddress', '🏠 Shop Address', s.invoiceShowAddress)}
        ${invToggle('invoiceShowPhone', '📞 Shop Phone', s.invoiceShowPhone)}
        ${invToggle('invoiceShowCashier', '👤 Cashier Name', s.invoiceShowCashier)}
        ${invToggle('invoiceShowItemBreakdown', '📋 Item-by-Item List', s.invoiceShowItemBreakdown)}
        ${invToggle('invoiceShowDiscount', '💸 Discount Lines', s.invoiceShowDiscount)}
        ${invToggle('invoiceShowPaymentMethod', '💳 Payment Method', s.invoiceShowPaymentMethod)}
        ${invToggle('invoiceShowNotes', '📝 Order Notes', s.invoiceShowNotes)}
        ${invToggle('invoiceShowQR', '🔳 QR Code', s.invoiceShowQR)}
        ${invToggle('invoiceShowFooter', '💬 Footer Message', s.invoiceShowFooter)}
        ${invToggle('invoiceShowEditedBadge', '✏️ "Edited" Note', s.invoiceShowEditedBadge)}
        ${invToggle('invoiceShowTerms', '📜 Short T&C on Receipt', s.invoiceShowTerms)}
        ${invToggle('invoiceShowPortalTerms', '🌐 "Full T&C on Portal" Line', s.invoiceShowPortalTerms !== false)}
      </div>
    </div>

    <div class="form-row cols-1">
      <div class="field">
        <label>Footer Message</label>
        <input id="cfFooter" value="${escapeHtml(s.invoiceFooter||'')}"/>
      </div>
    </div>
    <div class="form-row cols-1">
      <div class="field">
        <label>📜 Short Terms on Receipt <small style="color:var(--text-soft);font-weight:400;">(keep short to save paper!)</small></label>
        <textarea id="cfTerms" rows="10" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:12.5px;line-height:1.5;">${escapeHtml(s.invoiceTerms||'')}</textarea>
      </div>
    </div>
    <div class="form-row cols-1">
      <div class="field">
        <label>🌐 Full Terms &amp; Conditions (shown on Customer Portal page)
          <small style="color:var(--text-soft);font-weight:400;display:block;margin-top:2px;">Customers see this in a collapsible card on portal.html — no paper wasted! 📜</small>
        </label>
        <textarea id="cfPortalTerms" rows="10" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:13px;line-height:1.6;">${escapeHtml(s.portalTerms||'')}</textarea>
      </div>
    </div>

    <div class="form-row cols-1">
      <div class="field">
        <label>📱 WhatsApp Message Template</label>
        <textarea id="cfWaTpl" rows="8" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-family:monospace;font-size:12px;">${escapeHtml(s.whatsappTemplate||'')}</textarea>
        <small style="color:var(--text-soft);">Variables: {name} {shop} {invoice} {pcs} {items} {subtotal} {discount} {total} {paid} {due} {delivery} {type} {phone} {address} {footer}</small>
      </div>
    </div>

    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      ${reopenOrderId ? `<button class="btn btn-secondary" id="reopenBtn">Save & Preview</button>` : ''}
      <button class="btn btn-primary" id="saveBtn">💾 Save Settings</button>
    </div>
  `;
  openModal(html, { large: true, onOpen(m) {
    /* ---- live thermal logo preview ---- */
    const renderLogoPreview = async () => {
      const box = $('#logoPreviewInner', m);
      const meta = $('#logoPreviewMeta', m);
      if (!box) return;
      const cur = DB.settings();
      const test = Object.assign({}, cur, {
        invoicePaper: $('#cfPaper', m).value,
        invoiceLogoSize: +($('#cfLogoSize', m).value || 70),
        invoiceLogoMaxMm: +($('#cfLogoH', m).value || 20),
        invoiceLogoThreshold: +($('#cfLogoThr', m).value || 185),
        invoiceLogoMono: $('#cfLogoMono', m).checked
      });

      if (!cur.logoImage) {
        box.innerHTML = '<div style="padding:10px;color:var(--text-soft);font-size:12px;">No logo uploaded — the shop NAME will be printed instead.</div>';
        if (meta) meta.textContent = '';
        return;
      }

      if (!test.invoiceLogoMono) {
        box.innerHTML = '<div style="padding:10px;color:var(--text-soft);font-size:12px;">Thermal optimisation is OFF — the original colour logo will print.<br><b>Warning:</b> dark logos may print as a solid black block.</div>';
        if (meta) meta.textContent = '';
        return;
      }

      box.innerHTML = '<div style="padding:10px;color:var(--text-soft);font-size:12px;">Preparing preview…</div>';
      try {
        if (typeof THERMAL === 'undefined') throw new Error('thermal module missing');
        THERMAL.clearCache();
        const res = await THERMAL.prepare(test, {});
        if (!res) throw new Error('could not process');
        const mm  = Math.round(res.width / 8 * 10) / 10;
        const mmH = Math.round(res.height / 8 * 10) / 10;
        const dots = THERMAL.targetDots(test);
        // paper outline so the shopkeeper sees the real proportion on the roll
        const paperMm = test.invoicePaper === '58' ? 58 : 80;
        box.innerHTML =
          '<div style="width:' + paperMm + 'mm;max-width:100%;margin:0 auto;background:#fff;' +
          'border:1px dashed #cbd5e1;border-radius:4px;padding:4px 2px;">' +
            '<img src="' + res.dataUrl + '" style="width:' + mm + 'mm;max-width:' + mm + 'mm;' +
            'height:auto;max-height:' + mmH + 'mm;image-rendering:pixelated;display:block;margin:0 auto;"/>' +
            '<div style="text-align:center;font-size:9px;color:#94a3b8;margin-top:4px;">' + paperMm + 'mm paper</div>' +
          '</div>';
        if (meta) {
          meta.innerHTML = '📐 ' + mm + 'mm × ' + mmH + 'mm on paper (' + dots + ' dots wide) · ' +
            res.width + '×' + res.height + 'px · ' +
            (res.inverted ? '🔄 auto-inverted (dark logo)' : '◻️ used as-is');
        }
      } catch (e) {
        box.innerHTML = '<div style="padding:10px;color:var(--danger);font-size:12px;">Preview unavailable: ' + escapeHtml(e.message) + '</div>';
      }
    };

    ['cfPaper', 'cfLogoSize', 'cfLogoH', 'cfLogoThr'].forEach(id => {
      const el = $('#' + id, m);
      if (el) el.onchange = renderLogoPreview;
    });
    const monoEl = $('#cfLogoMono', m);
    if (monoEl) monoEl.onchange = renderLogoPreview;
    renderLogoPreview();

    const collect = () => {
      const patch = {
        invoiceFontSize: Math.max(10, Math.min(20, +$('#cfFont', m).value || 13)),
        invoiceWidth: +$('#cfWidth', m).value || 360,
        invoicePaper: $('#cfPaper', m).value === '58' ? '58' : '80',
        invoiceLogoSize: +($('#cfLogoSize', m).value || 70),
        invoiceLogoMaxMm: +($('#cfLogoH', m).value || 20),
        invoiceLogoThreshold: +($('#cfLogoThr', m).value || 185),
        invoiceLogoMono: $('#cfLogoMono', m).checked,
        invoiceMarginMm: +($('#cfMargin', m).value || 0),
        invoiceFooter: $('#cfFooter', m).value,
        invoiceTerms: $('#cfTerms', m).value,
        termsCustom: true,
        portalTerms: $('#cfPortalTerms', m).value,
        printDualCopy: $('#cfDual', m).checked,
        officeCopyWidth: +$('#cfOffW', m).value || 280,
        officeCopyFontSize: +$('#cfOffF', m).value || 11,
        whatsappTemplate: $('#cfWaTpl', m).value
      };
      $$('input[data-inv-toggle]', m).forEach(cb => { patch[cb.dataset.invToggle] = cb.checked; });
      return patch;
    };
    $('#saveBtn', m).onclick = () => { DB.saveSettings(collect()); toast('Invoice settings saved','success'); closeModal(); };
    const reopenBtn = $('#reopenBtn', m);
    if (reopenBtn) reopenBtn.onclick = () => { DB.saveSettings(collect()); toast('Saved','success'); closeModal(); setTimeout(()=>openInvoice(reopenOrderId), 100); };
  }});
}

function invToggle(key, label, currentVal) {
  const checked = currentVal === false ? '' : 'checked';
  return `<label style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:var(--surface);border:1px solid var(--border);border-radius:6px;cursor:pointer;">
    <input type="checkbox" data-inv-toggle="${key}" ${checked}/> ${label}
  </label>`;
}

/* ============================================================
   B2B ZERO-CASH DELIVERY CHALLAN (Thermal)
   ============================================================ */
function printChallan(orderId) {
  const o = DB.get('orders', orderId);
  if (!o) return;
  const c = DB.get('customers', o.customerId) || { name: 'Customer' };
  const s = DB.settings();
  // Challan keeps its own CH- series; strip any invoice prefix from the number.
  const invDigits = String(o.invoiceNo || '').replace(/\D/g, '');
  const challanNo = invDigits ? `CH-${invDigits.padStart(DB.invoicePad ? DB.invoicePad() : 3, '0')}` : 'CH-' + o.id.slice(-6).toUpperCase();
  /* ASLI pieces: qty × pieces-per-unit (Suit 3 Pcs × 2 = 6 pieces) */
  const totalPcs = (typeof DB.orderPieces === 'function')
    ? DB.orderPieces(o)
    : (o.items || []).reduce((sum, it) => sum + (it.qty || 0), 0);
  
  const width = Math.max(280, Math.min(400, +s.invoiceWidth || 300));
  const fontSize = Math.max(12, Math.min(20, (+s.invoiceFontSize || 13)));

  const html = `
    <div style="font-family:'Courier New', Courier, monospace; width:${width}px; padding:10px; color:#000; box-sizing:border-box;">
      <div style="text-align:center; margin-bottom:12px; border-bottom:2px dashed #000; padding-bottom:8px;">
        <div style="font-size:${fontSize+6}px; font-weight:900; margin-bottom:4px;">${escapeHtml(s.shopName)}</div>
        <div style="font-size:${fontSize}px; font-weight:bold; background:#000; color:#fff; display:inline-block; padding:4px 8px; letter-spacing:1px;">DELIVERY CHALLAN</div>
      </div>
      
      <div style="font-size:${fontSize}px; line-height:1.5; margin-bottom:12px;">
        <b>Client:</b> ${escapeHtml(c.name)}<br>
        <b>Challan #:</b> ${challanNo}<br>
        <b>Date:</b> ${fmtDate(o.createdAt)}<br>
        <b>Type:</b> B2B / Corporate
      </div>
      
      <table style="width:100%; font-size:${fontSize}px; border-collapse:collapse; margin-bottom:14px; border-top:2px solid #000; border-bottom:2px solid #000;">
        <thead>
          <tr>
            <th style="text-align:left; padding:6px 0; border-bottom:1px dashed #000;">Item Description</th>
            <th style="text-align:right; padding:6px 0; border-bottom:1px dashed #000;">Qty</th>
          </tr>
        </thead>
        <tbody>
          ${(o.items||[]).map(it => `
            <tr>
              <td style="padding:6px 0; font-weight:bold;">${escapeHtml(it.name)}</td>
              <td style="text-align:right; font-weight:bold; font-size:${fontSize+2}px;">${it.qty}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      
      <div style="text-align:right; font-weight:900; font-size:${fontSize+2}px; margin-bottom:20px;">
        Total Pieces: ${totalPcs}
      </div>
      
      <div style="text-align:center; font-size:${fontSize-2}px; font-weight:bold; border:2px solid #000; padding:6px; margin-bottom:30px; border-radius:4px;">
        * ZERO CASH MEMO *<br>Billed to Monthly Statement
      </div>
      
      <div style="border-top:1px solid #000; text-align:center; padding-top:6px; font-size:${fontSize-1}px; font-weight:bold; margin-bottom:14px; width:80%; margin-left:10%;">
        Receiver Signature & Stamp
      </div>
    </div>
  `;

  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  if (typeof printElement === 'function') printElement(wrap, { title: 'Delivery Challan' });
}
window.printChallan = printChallan;

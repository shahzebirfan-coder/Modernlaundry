/* ===================== POS (NEW SALE) ===================== */
let posState = {
  cart: [],
  customerId: 'cu1',
  discountType: 'fixed',   // 'fixed' or 'percent'
  discountValue: 0,
  deliveryCharge: 0,        // pickup & delivery charges — added AFTER discount
  prevBalance: 0,           // PURANA BAQI (register se) — invoice ke sath add hota hai
  activeCategory: 'all',
  search: ''
};
/* `posState` top-level `let` hai — draft module (pos-draft.js) ke liye window par
   bhi rakh dete hain, warna booking draft save/restore kaam nahi karta. */
try { window.posState = posState; } catch (e) {}

function renderPOS() {
  const content = `
    <div class="pos-layout">
      <!-- ⭐ ROZANA ITEMS — client: "daily use items ek side baar pe show karein"
           Ek tap se cart me chala jata hai (cashier ki speed ke liye). -->
      <aside class="pos-quick" id="posQuick">
        <div class="qp-head">
          <span>⭐ Rozana Items</span>
          <button class="qp-edit" id="qpEditBtn" title="List badlein">✏️</button>
        </div>
        <div class="qp-list" id="qpList"></div>
      </aside>

      <div class="pos-products">
        <div class="pos-search">
          <input id="posSearch" placeholder="🔍 ${t('pos.searchProducts')}" value="${escapeHtml(posState.search)}"/>
          <button class="btn btn-success" id="posQuickPay" title="${t('pos.receivePaymentTip')}">💰 ${t('pos.receivePayment')}</button>
          <button class="btn btn-secondary" id="addProductQuick">+ ${t('pos.quickAdd')}</button>
        </div>
        <div class="pos-categories" id="posCats"></div>
        <div class="product-grid" id="posGrid"></div>
      </div>

      <div class="pos-cart">
        <div class="cart-header">
          <h3>🛒 ${t('pos.currentSale')}</h3>
          <span id="posDraftPill" class="pos-draft-pill" style="display:none;">💾 Draft mehfooz</span>
          <button class="btn btn-ghost btn-sm" id="clearCart">${t('pos.clear')}</button>
        </div>
        <div class="cart-customer">
          <span class="ic">👤</span>
          <span class="name" id="custName">${t('pos.walkin')}</span>
          <button class="btn btn-secondary btn-sm" id="chooseCustBtn">Change</button>
        </div>
        <!-- ⚠️ PURANA BAQI alert — client: "Red mein show karein, customer ko inform karo" -->
        <div class="prev-bal-alert" id="prevBalAlert" style="display:none;">
          <div class="pba-main">⚠️ <b id="pbaText"></b></div>
          <div class="pba-note">Customer ko batayein — ye purana baqi is nayi invoice ke sath jud jayega.</div>
          <div class="pba-actions">
            <button class="btn btn-sm pba-add" id="pbaAddBtn">➕ Invoice me shamil karein</button>
            <button class="btn btn-sm pba-skip" id="pbaSkipBtn">Is dafa nahi</button>
          </div>
        </div>
        <div class="cart-items" id="cartItems"></div>
        <div class="cart-summary" id="cartSummary"></div>
      </div>
    </div>
  `;
  $('#app').innerHTML = renderLayout('pos', content);
  bindLayout();

  /* ============================================================
     DRAFT WAPAS (client: "refresh hone se saari booking hat jati hai")
     Cloud sync ki wajah se page reload ho jaye to bhi cart / customer /
     discount / delivery charge waise hi milte hain. Yeh restore SAATH
     render se pehle chalta hai, is liye pehli hi nazar me sab mojood.
     ============================================================ */
  let restoredDraft = null;
  try {
    if (window.POS_DRAFT) restoredDraft = window.POS_DRAFT.restore();
  } catch (e) { console.warn('[pos] draft restore skip', e); }

  renderQuickPicks();
  renderPosCats();
  renderPosGrid();
  renderCart();

  if (restoredDraft && restoredDraft.cart && restoredDraft.cart.length) {
    const n = restoredDraft.cart.length;
    const pcs = restoredDraft.cart.reduce((a, i) => a + (i.qty || 0), 0);
    toast('💾 Pichli booking wapas mil gayi — ' + n + ' item, ' + pcs + ' qty', 'success', 7000);
    if (restoredDraft.removed && restoredDraft.removed.length) {
      toast('⚠️ ' + restoredDraft.removed.length + ' item ab products me nahi hain — hata diye gaye', 'warning', 7000);
    }
  }
  if (window.updatePosDraftPill) window.updatePosDraftPill();

  const qpEdit = $('#qpEditBtn');
  if (qpEdit) qpEdit.onclick = openQuickPickEditor;

  $('#posSearch').oninput = (e) => { posState.search = e.target.value; renderPosGrid(); };
  $('#clearCart').onclick = () => {
    /* cart khali karne se pehle pooch (galti se draft zaya na ho) */
    const had = (posState.cart || []).length;
    const doClear = () => {
      posState.cart = []; posState.discountValue = 0; posState.deliveryCharge = 0; posState.prevBalance = 0;
      posState.customerId = 'cu1';
      if (window.POS_DRAFT) window.POS_DRAFT.clear();
      renderCart();
      if (window.updatePosDraftPill) window.updatePosDraftPill();
    };
    if (had && typeof confirmDialog === 'function') confirmDialog('Cart khali karein? (' + had + ' item hat jayenge)', doClear);
    else doClear();
  };
  $('#chooseCustBtn').onclick = openCustomerPicker;

  // Mobile: tap cart header to collapse/expand
  const cartEl = document.querySelector('.pos-cart');
  const cartHdr = document.querySelector('.cart-header');
  if (cartHdr && cartEl) {
    cartHdr.addEventListener('click', (e) => {
      // Don't collapse if user clicked the Clear button
      if (e.target.closest('button')) return;
      if (window.innerWidth <= 768) cartEl.classList.toggle('collapsed');
    });
    // Start collapsed on mobile
    if (window.innerWidth <= 768) cartEl.classList.add('collapsed');
  }
  $('#addProductQuick').onclick = openQuickAdd;
  $('#posQuickPay').onclick = () => openQuickPay();
}

/* ============================================================
   ⭐ ROZANA ITEMS (quick picks) — side rail
   Client: "daily use items (Shalwar Suit, Open Shirt, Dress Pant, Bedsheet)
   ek side baar par show karein taake jaldi book ho jaye."
   ============================================================ */
function renderQuickPicks() {
  const box = $('#qpList');
  if (!box) return;
  let items = [];
  try { items = (typeof DB.quickPicks === 'function') ? DB.quickPicks() : []; } catch (e) { items = []; }
  if (!items.length) {
    box.innerHTML = `<div class="qp-empty">Koi rozana item nahi.<br><button class="btn btn-secondary btn-sm" id="qpEmptyBtn">➕ Add karein</button></div>`;
    const b = $('#qpEmptyBtn'); if (b) b.onclick = openQuickPickEditor;
    return;
  }
  box.innerHTML = items.map(p => {
    const inCart = (posState.cart || []).find(c => c.productId === p.id);
    return `<button type="button" class="qp-item ${inCart ? 'in-cart' : ''}" data-id="${p.id}" title="${escapeHtml(p.name)} — ${fmtMoney(p.price)}">
      <span class="qp-emoji">${productImageHTML(p.image, 40)}</span>
      <span class="qp-text">
        <span class="qp-name">${escapeHtml(p.name)}</span>
        <span class="qp-price">${fmtMoney(p.price)}</span>
      </span>
      ${inCart ? `<span class="qp-badge">${inCart.qty}</span>` : ''}
    </button>`;
  }).join('');

  box.querySelectorAll('.qp-item').forEach(b => {
    b.onclick = () => {
      addToCart(b.dataset.id);
      try { SoundFX.play('click'); } catch (e) {}
      renderQuickPicks();                 // badge update
    };
  });
}

/* Rozana items ki list badalne ka modal */
function openQuickPickEditor() {
  const products = DB.all('products').filter(p => p.active !== false);
  const cur = new Set(((DB.all('quickPicks') || []).map(q => q.productId)));
  const html = `
    <h3>⭐ Rozana Items — list badlein</h3>
    <p class="sub">Jo items roz book hote hain unhe tick karein. Ye POS ki left side par ek tap ke liye aa jayenge.</p>
    <input id="qpSearch" placeholder="🔍 Item dhundein..." style="width:100%;margin-bottom:10px;padding:10px 12px;border:2px solid var(--border);border-radius:10px;"/>
    <div id="qpPickList" style="max-height:360px;overflow:auto;border:1px solid var(--border);border-radius:10px;"></div>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="qpClose">Close</button>
      <button class="btn btn-primary" id="qpSave">💾 Save</button>
    </div>`;
  openModal(html, { large: true, onOpen(m) {
    const listEl = $('#qpPickList', m);
    const draw = (q = '') => {
      const ql = q.toLowerCase();
      const rows = products.filter(p => !ql || p.name.toLowerCase().includes(ql) || String(p.category).includes(ql));
      listEl.innerHTML = rows.length ? rows.map(p => `
        <label class="qp-row" style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--border);cursor:pointer;">
          <input type="checkbox" data-pid="${p.id}" ${cur.has(p.id) ? 'checked' : ''}/>
          <span style="flex:1;"><b>${escapeHtml(p.name)}</b></span>
          <span style="color:var(--text-soft);font-size:12px;">${fmtMoney(p.price)}</span>
        </label>`).join('') : `<div class="empty" style="padding:20px;">No item found</div>`;
      listEl.querySelectorAll('input[data-pid]').forEach(cb => {
        cb.onchange = () => { if (cb.checked) cur.add(cb.dataset.pid); else cur.delete(cb.dataset.pid); };
      });
    };
    draw();
    $('#qpSearch', m).oninput = e => draw(e.target.value);
    $('#qpClose', m).onclick = closeModal;
    $('#qpSave', m).onclick = () => {
      /* list dobara banao (products ke order me) */
      DB._data.quickPicks = [];
      let sort = 0;
      products.forEach(p => { if (cur.has(p.id)) { sort += 1; DB.addQuickPick(p.id); } });
      /* sort number theek karo */
      (DB._data.quickPicks || []).forEach((q, idx) => { q.sort = idx + 1; });
      DB.save();
      closeModal();
      toast('Rozana items save ho gaye', 'success');
      renderQuickPicks();
    };
  }});
}

function renderPosCats() {
  const cats = DB.all('categories');
  const html = `
    <div class="cat-chip ${posState.activeCategory==='all'?'active':''}" data-cat="all">
      <div class="cat-icon">📋</div>
      <span>${t('pos.allCategories')}</span>
    </div>
    ${cats.map(c => {
      const iconHtml = (c.image && (c.image.startsWith('data:') || c.image.startsWith('http')))
        ? `<img src="${c.image}" alt=""/>`
        : (c.icon || '🏷️');
      return `<div class="cat-chip ${posState.activeCategory===c.id?'active':''}" data-cat="${c.id}">
        <div class="cat-icon">${iconHtml}</div>
        <span>${escapeHtml(c.name)}</span>
      </div>`;
    }).join('')}
  `;
  $('#posCats').innerHTML = html;
  $$('.cat-chip').forEach(ch => ch.onclick = () => { posState.activeCategory = ch.dataset.cat; renderPosCats(); renderPosGrid(); });
}

function renderPosGrid() {
  const products = DB.all('products').filter(p => p.active !== false);
  const filtered = products.filter(p => {
    if (posState.activeCategory !== 'all' && p.category !== posState.activeCategory) return false;
    if (posState.search && !p.name.toLowerCase().includes(posState.search.toLowerCase())) return false;
    return true;
  });
  if (!filtered.length) {
    $('#posGrid').innerHTML = `<div class="empty" style="grid-column:1/-1;"><div class="emoji">🔍</div><h4>No products found</h4></div>`;
    return;
  }
  $('#posGrid').innerHTML = filtered.map(p => `
    <div class="product-tile" data-id="${p.id}">
      <button class="star-pill ${DB.isQuickPick && DB.isQuickPick('qp_' + p.id) ? 'on' : ''}" data-star="${p.id}" title="Rozana items me shamil / nikal dein">${DB.isQuickPick && DB.isQuickPick('qp_' + p.id) ? '★' : '☆'}</button>
      <div class="add-pill">+</div>
      <div class="img">${productImageHTML(p.image, 160)}</div>
      <div class="pname">${escapeHtml(p.name)}</div>
      <div class="pprice">${fmtMoney(p.price)}</div>
    </div>
  `).join('');
  /* ⭐ product tile se hi rozana list me add/remove */
  $$('.star-pill').forEach(b => b.onclick = (ev) => {
    ev.stopPropagation();
    const pid = b.dataset.star;
    DB.toggleQuickPick('qp_' + pid);
    const on = !!(DB.isQuickPick && DB.isQuickPick('qp_' + pid));
    b.classList.toggle('on', on);
    b.textContent = on ? '★' : '☆';
    renderQuickPicks();
    toast(on ? '⭐ Rozana items me shamil ho gaya' : 'Rozana items se hata diya', 'success');
  });

  $$('.product-tile').forEach(t => t.onclick = (ev) => {
    const tile = ev.currentTarget;
    addToCart(tile.dataset.id);
    // "Added" flash animation
    tile.classList.add('added');
    setTimeout(() => tile.classList.remove('added'), 500);
    // Subtle sound
    try { SoundFX.play('click'); } catch(e) {}
    // Pulse cart icon for feedback
    const cart = document.querySelector('.pos-cart');
    if (cart) {
      cart.style.transition = 'transform .2s ease';
      cart.style.transform = 'scale(1.015)';
      setTimeout(() => cart.style.transform = '', 200);
    }
  });
}

function addToCart(productId) {
  const p = DB.get('products', productId);
  if (!p) return;
  const existing = posState.cart.find(i => i.productId === productId);
  /* `pieces` = is product ki ek unit mein kitne pieces (Suit 3 Pcs = 3).
     Invoice ka PIECES aur Hanger/Shopper isi se ginte hain — cart me snapshot
     rakhte hain taake baad me product badalne se purana order na badle. */
  const pcsPer = (typeof DB.piecesPerUnit === 'function') ? DB.piecesPerUnit(p) : 1;
  if (existing) existing.qty += 1;
  else posState.cart.push({ productId: p.id, name: p.name, image: p.image, price: p.price, originalPrice: p.price, qty: 1, pieces: pcsPer });
  renderCart();
}

/* ===== Calculate cart totals (shared) ===== */
function calcCartTotals() {
  const subtotal = posState.cart.reduce((s,i) => s + i.price * i.qty, 0);
  const settings = DB.settings();
  const taxPercent = settings.taxPercent || 0;
  const cust = DB.get('customers', posState.customerId);

  // Manual discount
  let manualDiscount = 0;
  if (posState.discountType === 'percent') {
    manualDiscount = Math.round(subtotal * (posState.discountValue || 0) / 100);
  } else {
    manualDiscount = posState.discountValue || 0;
  }
  manualDiscount = Math.min(subtotal, Math.max(0, manualDiscount));

  // Loyalty discount (auto-applied if customer has loyalty card)
  let loyaltyDiscount = 0;
  let loyaltyPercent = 0;
  if (cust && cust.loyaltyActive && cust.loyaltyDiscountPercent > 0) {
    loyaltyPercent = cust.loyaltyDiscountPercent;
    loyaltyDiscount = Math.round((subtotal - manualDiscount) * loyaltyPercent / 100);
  }

  const totalDiscount = manualDiscount + loyaltyDiscount;
  const taxable = Math.max(0, subtotal - totalDiscount);
  const tax = Math.round(taxable * taxPercent / 100);

  /* Pickup & delivery charges sit AFTER discount: they never join the
     subtotal, so a percentage discount can never eat into them. */
  const deliveryCharge = Math.max(0, Math.round(+(posState.deliveryCharge) || 0));
  const taxOnCharge = (DB.settings().deliveryChargeTaxable === true) ? Math.round(deliveryCharge * taxPercent / 100) : 0;
  const currentBill = taxable + tax + deliveryCharge + taxOnCharge;

  /* PURANA BAQI — customer ke pichle khule invoices ka jama.
     Grand total me add hota hai; paid isi total me se ghata kar due nikalta hai. */
  const prevBalance = Math.max(0, Math.round(+(posState.prevBalance) || 0));
  const total = currentBill + prevBalance;

  return { subtotal, manualDiscount, loyaltyDiscount, loyaltyPercent, totalDiscount, tax, taxPercent,
           deliveryCharge, taxOnCharge, currentBill, prevBalance, total };
}

/* ============================================================
   ⚠️ PURANA BAQI ALERT (cart ke andar, RED)
   Client: "invoice banate hue customer name enter ho jaye, phir agar us ka
   previous balance hai to niche RED alert show karein — customer ko inform karo."
   ============================================================ */
function paintPrevBalanceAlert() {
  const box = $('#prevBalAlert');
  if (!box) return;
  const cid = posState.customerId;
  if (!cid || cid === 'cu1') { box.style.display = 'none'; return; }

  const total = (typeof customerOpenBalance === 'function') ? customerOpenBalance(cid) : 0;
  const already = Math.max(0, +(posState.prevBalance) || 0);
  const open = Math.max(0, total - already);
  const cust = DB.get('customers', cid) || {};
  const ob = (typeof DB.customerOpeningBalance === 'function') ? DB.customerOpeningBalance(cid) : 0;

  if (total <= 0) { box.style.display = 'none'; return; }

  const txt = $('#pbaText');
  if (txt) {
    txt.textContent = (open > 0)
      ? `${cust.name || 'Is customer'} ka PURANA BAQI ${fmtMoney(open)} hai`
      : `${cust.name || 'Is customer'} ka purana baqi ${fmtMoney(total)} invoice me shamil ho chuka hai`;
  }
  const note = box.querySelector('.pba-note');
  if (note) {
    note.innerHTML = (open > 0)
      ? `Register/paper wala baqi: <b>${fmtMoney(ob)}</b>${total - ob > 0 ? ` • Pichli invoices ka baqi: <b>${fmtMoney(total - ob)}</b>` : ''}<br>Customer ko batayein — ye nayi invoice ke sath jud jayega.`
      : `Total ab: <b>${fmtMoney(total)}</b> — grand total me shamil hai.`;
  }
  const addBtn = $('#pbaAddBtn');
  const skipBtn = $('#pbaSkipBtn');
  if (addBtn) {
    addBtn.style.display = open > 0 ? '' : 'none';
    addBtn.onclick = () => {
      posState.prevBalance = total;
      paintPrevBalanceAlert();
      if ($('#prevBalInput')) $('#prevBalInput').value = total;
      if (typeof toast === 'function') toast(`Purana baqi ${fmtMoney(total)} invoice me shamil`, 'success');
      renderCart();
    };
  }
  if (skipBtn) {
    skipBtn.style.display = open > 0 ? '' : 'none';
    skipBtn.onclick = () => { box.style.display = 'none'; };
  }
  box.style.display = 'block';
}

function renderCart() {
  const items = posState.cart;
  /* har render = state badla → draft foran save (debounced) */
  try { if (window.POS_DRAFT) window.POS_DRAFT.save(); } catch (e) {}
  const cust = DB.get('customers', posState.customerId);
  
  // Loyalty expiry check
  if (cust && cust.loyaltyActive && cust.loyaltyExpiry && cust.loyaltyExpiry < isoDay()) {
    cust.loyaltyActive = false; // Expired for this transaction
    if (!posState._loyaltyWarned) {
      toast(`Loyalty card expired on ${fmtDateShort(cust.loyaltyExpiry)}`, 'error');
      posState._loyaltyWarned = true;
    }
  }

  const custLabel = cust
    ? `${cust.name}${cust.phone? ` • ${cust.phone}`:''}${cust.loyaltyActive? ` ⭐${cust.loyaltyDiscountPercent}%`: (cust.loyaltyExpiry && cust.loyaltyExpiry < isoDay() ? ' ❌ Expired' : '')}`
    : 'Walk-in Customer';
  $('#custName').textContent = custLabel;

  /* ⚠️ PURANA BAQI — RED alert (client: "customer name enter hote hi niche alert show karein") */
  paintPrevBalanceAlert();

  if (!items.length) {
    $('#cartItems').innerHTML = `<div class="cart-empty"><div class="emoji">🛒</div><div>Cart is empty<br><small>Tap a product to add it</small></div></div>`;
    $('#cartSummary').innerHTML = `<button class="btn btn-primary btn-block btn-lg" disabled>${t('pos.bookOrderArrow')}</button>`;
    return;
  }

  const cur = DB.settings().currency;
  $('#cartItems').innerHTML = items.map((it,i) => {
    const origPrice = it.originalPrice != null ? it.originalPrice : it.price;
    const priceChanged = it.price !== origPrice;
    return `
    <div class="cart-item">
      <div class="ci-img">${productImageHTML(it.image, 40)}</div>
      <div class="ci-info">
        <div class="ci-name">${escapeHtml(it.name)}${priceChanged?` <span title="Price edited (was ${fmtMoney(origPrice)})" style="font-size:10px;background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:6px;">✏️ edited</span>`:''}${(Math.max(1, parseInt(it.pieces || 1, 10)) > 1) ? ` <span title="Ek unit mein itne pieces — invoice par PIECES isi se barhta hai" style="font-size:10px;background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:6px;font-weight:800;">${Math.max(1, parseInt(it.pieces, 10))} pcs/unit</span>` : ''}${(Math.max(1, parseInt(it.pieces || 1, 10)) > 1) ? `<span style="font-size:11px;color:#0369a1;font-weight:700;margin-left:4px;">= ${Math.max(1, parseInt(it.pieces,10)) * Math.max(1, parseInt(it.qty,10))} pieces</span>` : ''}</div>
        <div class="ci-price" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
          <span style="font-size:11px;color:var(--text-soft);">${cur}</span>
          <input type="number" class="ci-price-input" data-i="${i}" value="${it.price}" min="0" step="1" title="Click to change price" style="width:72px;padding:3px 6px;border:1px solid var(--border);border-radius:6px;font-weight:700;color:var(--primary);background:var(--surface);text-align:right;"/>
          <span style="font-size:11px;color:var(--text-soft);">× ${it.qty} =</span>
          <b>${fmtMoney(it.price*it.qty)}</b>
          ${priceChanged?`<button class="ci-reset" data-i="${i}" title="Reset to original price (${fmtMoney(origPrice)})" style="background:none;border:none;cursor:pointer;font-size:11px;color:var(--text-soft);text-decoration:underline;padding:0 2px;">↺ reset</button>`:''}
        </div>
      </div>
      <div class="qty-ctrl">
        <button data-act="minus" data-i="${i}">−</button>
        <input type="number" min="1" value="${it.qty}" data-i="${i}" />
        <button data-act="plus" data-i="${i}">+</button>
      </div>
      <button class="ci-rm" data-act="remove" data-i="${i}">🗑️</button>
    </div>`;
  }).join('');

  // Inline price editor
  $$('.ci-price-input').forEach(inp => {
    inp.onfocus = () => inp.select();
    const save = () => {
      const i = +inp.dataset.i;
      const newPrice = Math.max(0, parseFloat(inp.value) || 0);
      const it = posState.cart[i];
      if (it.originalPrice == null) it.originalPrice = it.price;
      it.price = newPrice;
      renderCart();
    };
    inp.onblur = save;
    inp.onkeydown = (e) => { if (e.key === 'Enter') { save(); } };
  });
  $$('.ci-reset').forEach(b => b.onclick = () => {
    const i = +b.dataset.i;
    const it = posState.cart[i];
    if (it.originalPrice != null) { it.price = it.originalPrice; it.originalPrice = null; renderCart(); toast('Price reset','success'); }
  });

  $$('.qty-ctrl button, .ci-rm').forEach(b => b.onclick = () => {
    const i = +b.dataset.i;
    if (b.dataset.act === 'plus') posState.cart[i].qty++;
    else if (b.dataset.act === 'minus') posState.cart[i].qty = Math.max(1, posState.cart[i].qty-1);
    else if (b.dataset.act === 'remove') posState.cart.splice(i,1);
    renderCart();
  });
  $$('.qty-ctrl input').forEach(inp => inp.onchange = () => {
    const i = +inp.dataset.i;
    posState.cart[i].qty = Math.max(1, parseInt(inp.value)||1);
    renderCart();
  });

  const tot = calcCartTotals();

  /* ---------------------------------------------------------------
     Summary skeleton — ek hi baar banti hai. Har keystroke par sirf
     numbers (textContent) badalte hain, HTML dobara nahi banti.
     Pehle har input par innerHTML reset hoti thi, is liye input ka
     DOM node mar jata tha aur doosra digit type nahi hota tha
     (50% ke liye "5" likhna parta tha, phir field dobara click karni
     parti thi). Ab multi-digit value normal tareeqe se type hoti hai.
     --------------------------------------------------------------- */
  /* Top: sirf subtotal. Neeche: discount/loyalty/tax/charge + TOTAL.
     (Pehle poora money block upar aa gaya tha — order wapas theek kiya.) */
  const summaryHtml = (tot) => `
    <div class="row"><span>Subtotal</span><span id="sumSubtotal">${fmtMoney(tot.subtotal)}</span></div>

    <!-- DISCOUNT -->
    <div style="background:var(--surface);border:1px dashed var(--border);border-radius:8px;padding:8px;margin:6px 0;">
      <div style="display:flex;gap:6px;margin-bottom:6px;">
        <label style="flex:1;display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
          <input type="radio" name="discType" value="fixed" ${posState.discountType==='fixed'?'checked':''}/> Fixed (${DB.settings().currency})
        </label>
        <label style="flex:1;display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
          <input type="radio" name="discType" value="percent" ${posState.discountType==='percent'?'checked':''}/> Percent (%)
        </label>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="font-size:12px;color:var(--text-soft);flex:1;">Discount</span>
        <input type="text" inputmode="numeric" pattern="[0-9]*" id="discValueInput" value="${posState.discountValue || ''}"
               placeholder="0" autocomplete="off"
               style="width:96px;text-align:right;font-size:17px;font-weight:800;padding:8px 10px;border:2px solid var(--primary);border-radius:8px;background:#fff;"/>
        <span id="discSuffix" style="font-size:13px;font-weight:700;width:44px;">${posState.discountType==='percent'?'%':DB.settings().currency}</span>
      </div>
      <div class="disc-chips">
        ${(posState.discountType==='percent' ? [5,10,15,20,25,50,100] : [50,100,200,500,1000])
          .map(v => `<button type="button" class="disc-chip" data-disc="${v}">${posState.discountType==='percent' ? v+'%' : v}</button>`)
          .join('')}
        <button type="button" class="disc-chip clear" data-disc="0">Clear</button>
      </div>
      <div style="font-size:10px;color:var(--text-soft);margin-top:4px;">Box par click karein aur seedha <b>50</b> likh dein — purani value khud replace ho jati hai.</div>
    </div>

    <!-- DELIVERY CHARGE (discount ke baad) -->
    ${DB.settings().deliveryChargeEnabled === false ? '' : `
    <div style="background:#fff7ed;border:1px dashed #f59e0b;border-radius:8px;padding:8px;margin:6px 0;">
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="font-size:12px;flex:1;color:#92400e;font-weight:700;">🚚 ${escapeHtml(DB.deliveryChargeLabel())}</span>
        <input type="text" inputmode="numeric" pattern="[0-9]*" id="delChargeInput" value="${posState.deliveryCharge || ''}" placeholder="0" autocomplete="off"
               style="width:96px;text-align:right;font-size:15px;font-weight:700;padding:8px 10px;border:2px solid #f59e0b;border-radius:8px;background:#fff;"/>
      </div>
      <div style="font-size:10px;color:#b45309;margin-top:4px;">Discount ke <b>baad</b> add hota hai — discount is par lagta nahi.</div>
    </div>`}

    <!-- MONEY LINES -->
    <div id="sumDiscLine" style="display:${tot.manualDiscount>0?'block':'none'};">
      <div class="row" style="color:var(--danger);"><span>Discount</span><span id="sumDiscAmt">− ${fmtMoney(tot.manualDiscount)}</span></div>
    </div>
    <div id="sumLoyLine" style="display:${tot.loyaltyDiscount>0?'block':'none'};">
      <div class="row" style="color:var(--success);"><span id="sumLoyLbl">⭐ Loyalty (${tot.loyaltyPercent}%)</span><span id="sumLoyAmt">− ${fmtMoney(tot.loyaltyDiscount)}</span></div>
    </div>
    <div id="sumTaxLine" style="display:${tot.taxPercent>0?'block':'none'};">
      <div class="row"><span id="sumTaxLbl">Tax (${tot.taxPercent}%)</span><span id="sumTaxAmt">${fmtMoney(tot.tax)}</span></div>
    </div>
    <div id="sumChargeLine" style="display:${tot.deliveryCharge>0?'block':'none'};">
      <div class="row" style="color:#b45309;font-weight:700;"><span id="sumChargeLbl">🚚 ${escapeHtml(DB.deliveryChargeLabel())}</span><span id="sumChargeAmt">${fmtMoney(tot.deliveryCharge)}</span></div>
    </div>
    <!-- PURANA BAQI (register se) -->
    <div style="background:#fff1f2;border:1px dashed #ef4444;border-radius:8px;padding:8px;margin:6px 0;">
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="font-size:12px;flex:1;color:#991b1b;font-weight:700;">📋 Purana Baqi <span style="font-weight:400;">(optional)</span></span>
        <input type="text" inputmode="numeric" pattern="[0-9]*" id="prevBalInput" value="${posState.prevBalance || ''}" placeholder="0" autocomplete="off"
               style="width:96px;text-align:right;font-size:15px;font-weight:700;padding:8px 10px;border:2px solid #ef4444;border-radius:8px;background:#fff;"/>
      </div>
      <div id="prevBalHint" style="font-size:10.5px;color:#b91c1c;margin-top:4px;display:${posState.prevBalance>0?'block':'none'};">
        ${posState.prevBalance>0?`Purana baqi ${fmtMoney(posState.prevBalance)} grand total me shamil hai.`:''}
      </div>
    </div>
    <div id="sumPrevLine" style="display:${tot.prevBalance>0?'block':'none'};">
      <div class="row" style="color:#b91c1c;font-weight:700;"><span>📋 Purana Baqi</span><span id="sumPrevAmt">${fmtMoney(tot.prevBalance)}</span></div>
    </div>
    <div class="row" style="border-top:1px dashed var(--border);margin-top:6px;padding-top:6px;"></div>
    <div class="row total"><span>Total</span><span class="v" id="sumTotal">${fmtMoney(tot.total)}</span></div>
    <button class="btn btn-primary btn-block btn-lg" id="checkoutBtn" style="margin-top:10px;">${window.t('pos.bookOrderArrow')}</button>
  `;

  /* Sirf numbers refresh — koi input dobara nahi banti, is liye focus/caret safe */
  const paintMoney = (t2) => {
    const set = (sel, val) => { const el = $(sel); if (el) el.textContent = val; };
    set('#sumSubtotal', fmtMoney(t2.subtotal));
    set('#sumDiscAmt', '− ' + fmtMoney(t2.manualDiscount));
    set('#sumLoyAmt', '− ' + fmtMoney(t2.loyaltyDiscount));
    set('#sumLoyLbl', `⭐ Loyalty (${t2.loyaltyPercent}%)`);
    set('#sumTaxAmt', fmtMoney(t2.tax));
    set('#sumTaxLbl', `Tax (${t2.taxPercent}%)`);
    set('#sumChargeAmt', fmtMoney(t2.deliveryCharge));
    set('#sumPrevAmt', fmtMoney(t2.prevBalance));
    set('#sumTotal', fmtMoney(t2.total));
    const show = (id, on) => { const el = $(id); if (el) el.style.display = on ? 'block' : 'none'; };
    show('#sumDiscLine', t2.manualDiscount > 0);
    show('#sumLoyLine', t2.loyaltyDiscount > 0);
    show('#sumTaxLine', t2.taxPercent > 0);
    show('#sumChargeLine', t2.deliveryCharge > 0);
    show('#sumPrevLine', t2.prevBalance > 0);
  };

  /* Shared helper (utils.js) — click par poora value select, seedha type */
  const easyNumber = window.easyNumber;

  const bindSummary = () => {
    /* --- discount mode --- */
    $$('input[name="discType"]').forEach(r => r.onchange = e => {
      posState.discountType = e.target.value;
      // percentage mode mein 100 se zyada nahi
      if (posState.discountType === 'percent' && posState.discountValue > 100) posState.discountValue = 100;
      const sfx = $('#discSuffix');
      if (sfx) sfx.textContent = posState.discountType === 'percent' ? '%' : DB.settings().currency;
      const inp = $('#discValueInput');
      if (inp && String(inp.value || '') !== String(posState.discountValue || '')) inp.value = posState.discountValue || '';
      // quick buttons ko naye mode ke mutabiq badal dein (re-render sirf yahan)
      renderCart();
    });

    /* --- discount value: type karte hi total update, focus kahin nahi jata --- */
    const dInp = $('#discValueInput');
    easyNumber(dInp, {
      min: 0,
      max: () => (posState.discountType === 'percent' ? 100 : Infinity),
      onChange: (v) => { posState.discountValue = v; if (window.POS_DRAFT) window.POS_DRAFT.save(); paintMoney(calcCartTotals()); }
    });
    /* --- quick discount chips --- */
    $$('[data-disc]').forEach(b => b.onclick = () => {
      const v = Math.max(0, +b.dataset.disc || 0);
      posState.discountValue = v;
      const inp = $('#discValueInput');
      if (inp) inp.value = v || '';
      paintMoney(calcCartTotals());
      if (inp) { try { inp.focus(); inp.select(); } catch (e) {} }
    });

    /* --- delivery charge --- */
    const dc = $('#delChargeInput');
    if (dc) {
      easyNumber(dc, {
        min: () => Math.max(0, +(DB.settings().deliveryChargeMin || 0)),
        max: () => { const st = DB.settings(); return Math.max(+(st.deliveryChargeMin || 0), +(st.deliveryChargeMax || 5000)); },
        onChange: (v) => { posState.deliveryCharge = v; if (window.POS_DRAFT) window.POS_DRAFT.save(); paintMoney(calcCartTotals()); }
      });
    }
    /* --- purana baqi (typed by staff) --- */
    const pb = $('#prevBalInput');
    if (pb) {
      easyNumber(pb, {
        min: 0,
        onChange: (v) => { posState.prevBalance = v; if (window.POS_DRAFT) window.POS_DRAFT.save(); paintMoney(calcCartTotals()); if ($('#prevBalHint')) $('#prevBalHint').style.display = v > 0 ? 'block' : 'none'; }
      });
    }
    $('#checkoutBtn').onclick = openBookingForm;
  };
  $('#cartSummary').innerHTML = summaryHtml(tot);
  bindSummary();
}

/* ===== PURANA BAQI (Previous Balance) =====
   Client ka masla: kal se software start ho raha hai, purane customers ke balance
   register me hain. Har invoice par "previous remaining balance" add ho sake, aur
   agli dafa system KHUD bata de ke is customer ka purana baqi kitna hai.

   Model (simple aur reliable):
     • Har order par `due` = us invoice ka baqi (paid kam hone par khud ghatta hai).
     • Customer ka PURANA BAQI = us ke tamam chalu orders ke `due` ka jama.
     • Naye order par purana baqi `prevBalance` me save hota hai aur
       `total` (grand total) me add ho jata hai:
            total = currentBill + prevBalance
            due   = total − paid
       Is liye ledger / reports / dashboard sab pehle ki tarah sahi rehte hain.
*/
function customerOpenBalance(customerId, excludeOrderId) {
  if (!customerId || customerId === 'cu1') return 0;
  /* purana baqi jo customer form se register/paper se record hua (openingBalance) */
  let bal = (typeof DB.customerOpeningBalance === 'function') ? DB.customerOpeningBalance(customerId) : 0;
  (DB.all('orders') || []).forEach(o => {
    if (o.customerId !== customerId) return;
    if (excludeOrderId && o.id === excludeOrderId) return;
    if (o.status === 'cancelled') return;
    bal += Math.max(0, +(o.due || 0));
  });
  return Math.round(bal);
}
window.customerOpenBalance = customerOpenBalance;

/* ===== CUSTOMER PICKER ===== */
function openCustomerPicker() {
  const customers = DB.all('customers');
  const html = `
    <h3>Choose Customer</h3>
    <p class="sub">Search by name, phone, or loyalty number.</p>
    <div class="field">
      <input id="custSearch" placeholder="🔍 Search by name, phone, or loyalty card..." style="margin-bottom:10px;" />
    </div>
    <div id="custList" style="max-height:340px;overflow:auto;border:1px solid var(--border);border-radius:8px;"></div>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="closeBtn">Cancel</button>
      <button class="btn btn-primary" id="newCustBtn">+ Add New Customer</button>
    </div>
  `;
  openModal(html, { onOpen(m) {
    const renderList = (q='') => {
      const ql = q.toLowerCase();
      const filtered = customers.filter(c => !q
        || c.name.toLowerCase().includes(ql)
        || (c.phone||'').includes(q)
        || (c.loyaltyNo||'').toLowerCase().includes(ql));
      $('#custList', m).innerHTML = filtered.length ? filtered.map(c => `
        <div class="cust-row" data-id="${c.id}" style="padding:12px 14px;border-bottom:1px solid var(--border);cursor:pointer;display:flex;align-items:center;gap:10px;">
          <div style="width:38px;height:38px;border-radius:50%;background:var(--primary-light);display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--primary);">${(c.name||'?').charAt(0).toUpperCase()}</div>
          <div style="flex:1;min-width:0;">
            <b>${escapeHtml(c.name)}</b>
            ${c.loyaltyActive?`<span class="badge paid" style="margin-left:6px;">⭐ ${escapeHtml(c.loyaltyNo)} • ${c.loyaltyDiscountPercent}%</span>`:''}
            <div style="font-size:12px;color:var(--text-soft);">${escapeHtml(c.phone || 'No phone')}</div>
          </div>
        </div>
      `).join('') : `<div class="empty"><div class="emoji">👤</div><p>No customer found</p></div>`;
      $$('.cust-row', m).forEach(r => r.onclick = () => { posState.customerId = r.dataset.id; closeModal(); renderCart(); });
    };
    renderList();
    $('#custSearch', m).oninput = e => renderList(e.target.value);
    $('#closeBtn', m).onclick = closeModal;
    $('#newCustBtn', m).onclick = () => openCustomerForm(null, (newC) => { posState.customerId = newC.id; renderCart(); });
  }});
}

/* ===== BOOKING FORM (Step 1 — order details) ===== */
function openBookingForm() {
  if (!posState.cart.length) return;
  const cust = DB.get('customers', posState.customerId) || { name:'Walk-in Customer', phone:'', address:'' };
  const tot = calcCartTotals();
  const defaultDays = DB.settings().defaultDeliveryDays || 2;
  const today = new Date();
  const todayStr = today.toLocaleDateString('en-GB', { weekday:'long', day:'2-digit', month:'short', year:'numeric' });
  const bookingDateIso = isoDay(today);

  const html = `
    <h3>📝 ${t('book.title')}</h3>
    <p class="sub">Fill customer & delivery details, then choose payment.</p>

    <!-- Purana baqi reminder (jab customer chuna jaye) -->
    <div id="prevBalBanner" class="prev-bal-alert" style="display:none;margin:0 0 12px;">
      <div class="pba-main">⚠️ <b id="prevBalTxt"></b></div>
      <div class="pba-note" id="prevBalNote"></div>
      <div class="pba-actions">
        <button type="button" class="btn btn-sm pba-add" id="addPrevBalBtn">➕ Invoice me shamil karein</button>
      </div>
    </div>

    <!-- Booking Info -->
    <div style="background:var(--surface-alt);border-radius:10px;padding:14px;margin-bottom:14px;">
      <div style="font-size:12px;color:var(--text-soft);margin-bottom:4px;">📅 ${t('book.bookingDate')} (auto)</div>
      <div style="font-weight:700;font-size:15px;">${todayStr}</div>
      ${DB.currentUser().role === 'admin' ? `
      <div style="margin-top:10px;border-top:1px dashed var(--border);padding-top:10px;">
        <label style="font-size:12px;font-weight:700;color:#0b3f80;display:block;margin-bottom:4px;">🔙 Purani tareekh (backdate) — sirf Admin</label>
        <input type="date" id="bBackDate" max="${isoDay()}" style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:14px;"/>
        <div style="font-size:11px;color:var(--text-soft);margin-top:4px;">Khali chhorein = aaj ki tareekh. Bijli/internet band tha to purani invoice isi se banayein.</div>
      </div>` : ''}
    </div>

    <!-- Customer Form -->
    <div style="background:#dbeafe;border-left:4px solid #3b82f6;padding:10px 12px;border-radius:8px;margin-bottom:10px;font-size:12px;color:#1e40af;">
      💡 <b>Tip:</b> Type the customer's phone number — if they exist, all their details fill automatically!
    </div>
    <div class="form-row">
      <div class="field" style="position:relative;">
        <label>Contact Number <span style="font-weight:400;color:var(--text-soft);font-size:11px;">(optional)</span></label>
        <input id="bCustPhone" value="${escapeHtml(cust.phone||'')}" placeholder="03XX-XXXXXXX" autocomplete="off"/>
        <div id="custSuggest" style="display:none;position:absolute;top:100%;left:0;right:0;background:var(--surface);border:1px solid var(--border);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.15);max-height:280px;overflow-y:auto;z-index:1000;margin-top:4px;"></div>
      </div>
      <div class="field" style="position:relative;">
        <label>${t('book.customerName')} * <span id="custFoundBadge" style="display:none;font-size:11px;font-weight:700;color:var(--success);margin-left:6px;">✅ EXISTING CUSTOMER</span></label>
        <input id="bCustName" value="${escapeHtml(cust.name==='Walk-in Customer'?'':cust.name)}" placeholder="Full name" autocomplete="off"/>
        <div id="nameSuggest" style="display:none;position:absolute;top:100%;left:0;right:0;background:var(--surface);border:1px solid var(--border);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.15);max-height:280px;overflow-y:auto;z-index:1000;margin-top:4px;"></div>
      </div>
    </div>
    <div class="form-row cols-1">
      <div class="field">
        <label>Address (optional)</label>
        <input id="bCustAddr" value="${escapeHtml(cust.address||'')}" placeholder="Home / shop address"/>
      </div>
    </div>

    <!-- Loyalty card -->
    <div class="form-row" style="background:var(--surface-alt);padding:10px;border-radius:8px;margin-bottom:14px;">
      <div class="field" style="margin:0;">
        <label>⭐ Loyalty Card (optional)</label>
        <input id="bLoyaltyNo" value="${escapeHtml(cust.loyaltyNo||'')}" placeholder="Loyalty card number"/>
      </div>
      <div class="field" style="margin:0;">
        <label>Loyalty Discount %</label>
        <input type="text" inputmode="numeric" pattern="[0-9]*" id="bLoyaltyPct" value="${cust.loyaltyDiscountPercent||0}" autocomplete="off" style="text-align:right;font-weight:700;"/>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text-soft);margin-bottom:14px;">
      ✨ Tick "Activate Loyalty" to auto-apply this discount to ALL future orders for this customer.
      <label style="display:block;margin-top:6px;"><input type="checkbox" id="bLoyaltyActive" ${cust.loyaltyActive?'checked':''}/> Activate Loyalty</label>
      <button class="btn btn-ghost btn-sm" id="genLoyaltyBtn" style="margin-top:4px;">🎫 Auto-generate Loyalty Number</button>
    </div>

    <!-- Delivery -->
    <div class="form-row">
      <div class="field">
        <label>📅 Delivery in</label>
        <select id="bDeliveryDays">
          <option value="1" ${defaultDays==1?'selected':''}>1 day (tomorrow)</option>
          <option value="2" ${defaultDays==2?'selected':''}>2 days</option>
          <option value="3" ${defaultDays==3?'selected':''}>3 days</option>
          <option value="4" ${defaultDays==4?'selected':''}>4 days</option>
          <option value="5" ${defaultDays==5?'selected':''}>5 days</option>
          <option value="7">1 week</option>
          <option value="custom">Custom date...</option>
        </select>
      </div>
      <div class="field">
        <label>${t('book.deliveryDate')}</label>
        <input type="date" id="bDeliveryDate" value="${isoDay(new Date(Date.now()+defaultDays*86400000))}"/>
      </div>
    </div>

    <!-- Packaging style -->
    <div class="form-row cols-1" style="margin-bottom:8px;">
      <div class="field">
        <label>📦 Packaging / Delivery Type *</label>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          <label class="pack-opt" style="display:flex;flex-direction:column;align-items:center;padding:14px 6px;border:2px solid var(--border);border-radius:10px;cursor:pointer;background:var(--surface);">
            <input type="radio" name="bDelType" value="hanger" checked style="margin-bottom:6px;"/>
            <span style="font-size:28px;">🧥</span>
            <b style="font-size:13px;margin-top:4px;">${t('book.hanger')}</b>
            <span style="font-size:10px;color:var(--text-soft);">Keep on hangers</span>
          </label>
          <label class="pack-opt" style="display:flex;flex-direction:column;align-items:center;padding:14px 6px;border:2px solid var(--border);border-radius:10px;cursor:pointer;background:var(--surface);">
            <input type="radio" name="bDelType" value="fold" style="margin-bottom:6px;"/>
            <span style="font-size:28px;">📦</span>
            <b style="font-size:13px;margin-top:4px;">${t('book.fold')}</b>
            <span style="font-size:10px;color:var(--text-soft);">Fold & pack</span>
          </label>
          <label class="pack-opt" style="display:flex;flex-direction:column;align-items:center;padding:14px 6px;border:2px solid var(--border);border-radius:10px;cursor:pointer;background:var(--surface);">
            <input type="radio" name="bDelType" value="both" style="margin-bottom:6px;"/>
            <span style="font-size:28px;">🧺</span>
            <b style="font-size:13px;margin-top:4px;">${t('book.both')}</b>
            <span style="font-size:10px;color:var(--text-soft);">As specified</span>
          </label>
        </div>
      </div>
    </div>

    <div class="form-row cols-1">
      <div class="field">
        <label>Notes (optional)</label>
        <input id="bNotes" placeholder="e.g. Use no starch, urgent"/>
      </div>
    </div>

    <!-- Pickup & delivery charges — added AFTER discount -->
    ${DB.settings().deliveryChargeEnabled === false ? '' : `
    <div class="form-row cols-1" style="margin-bottom:8px;">
      <div class="field">
        <label>🚚 ${escapeHtml(DB.deliveryChargeLabel())} <span style="font-weight:400;color:var(--text-soft);font-size:11px;">(optional — customer ke ghar se pickup / wapas delivery)</span></label>
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="text" inputmode="numeric" pattern="[0-9]*" id="bDeliveryCharge" placeholder="0" autocomplete="off"
                 value="${posState.deliveryCharge || ''}"
                 style="flex:1;font-size:16px;font-weight:700;text-align:right;padding:10px 12px;border:2px solid #f59e0b;border-radius:8px;background:#fffdf8;"/>
          <span style="font-size:13px;font-weight:700;color:#92400e;">${DB.settings().currency || 'Rs.'}</span>
        </div>
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-dc="0">Counter Pick (0)</button>
          ${[200,300,500].map(v => `<button type="button" class="btn btn-secondary btn-sm" data-dc="${v}">${DB.settings().currency || 'Rs.'} ${v}</button>`).join('')}
        </div>
        <small style="color:#b45309;display:block;margin-top:4px;">Ye charge <b>discount ke baad</b> add hota hai — discount is par lagta nahi.</small>
      </div>
    </div>`}

    <!-- Total summary -->
    <div style="background:var(--primary-light);padding:14px;border-radius:10px;margin-bottom:14px;" id="bTotalBox">
      <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Subtotal</span><span>${fmtMoney(tot.subtotal)}</span></div>
      ${tot.manualDiscount>0?`<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--danger);"><span>Manual Discount</span><span>− ${fmtMoney(tot.manualDiscount)}</span></div>`:''}
      ${tot.loyaltyDiscount>0?`<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--success);"><span>⭐ Loyalty Discount</span><span>− ${fmtMoney(tot.loyaltyDiscount)}</span></div>`:''}
      <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;"><span>Amount after discount</span><span id="bAfterDisc">${fmtMoney(tot.subtotal - tot.totalDiscount)}</span></div>
      ${tot.tax>0?`<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-soft);"><span>+ Tax (${tot.taxPercent}%)</span><span>${fmtMoney(tot.tax)}</span></div>`:''}
      <div id="bChargeLine" style="display:${tot.deliveryCharge>0?'flex':'none'};justify-content:space-between;font-size:13px;color:#b45309;font-weight:700;"><span>+ 🚚 ${escapeHtml(DB.deliveryChargeLabel())}</span><span id="bChargeVal">${fmtMoney(tot.deliveryCharge)}</span></div>
      ${tot.prevBalance>0?`<div style="display:flex;justify-content:space-between;font-size:13px;color:#b91c1c;font-weight:700;"><span>📋 Purana Baqi</span><span>+ ${fmtMoney(tot.prevBalance)}</span></div>`:''}
      <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:800;color:var(--primary);margin-top:6px;border-top:1px dashed rgba(0,0,0,.1);padding-top:6px;"><span>TOTAL</span><span id="bTotalVal">${fmtMoney(tot.total)}</span></div>
    </div>

    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancelBtn">Cancel</button>
      <button class="btn btn-primary" id="nextBtn">Next → Payment 💳</button>
    </div>
  `;
  openModal(html, { large: true, onOpen(m) {
    /* ---- Pickup & delivery charge: live, and always OUTSIDE the discount ---- */
    const st = DB.settings();
    const chMin = Math.max(0, +(st.deliveryChargeMin || 0));
    const chMax = Math.max(chMin, +(st.deliveryChargeMax || 5000));
    const totNow = () => calcCartTotals();
    const syncCharge = (raw) => {
      const v = Math.min(chMax, Math.max(chMin, parseFloat(raw) || 0));
      posState.deliveryCharge = v;
      const t2 = totNow();
      if ($('#bChargeLine', m)) {
        $('#bChargeLine', m).style.display = t2.deliveryCharge > 0 ? 'flex' : 'none';
        $('#bChargeVal', m).textContent = fmtMoney(t2.deliveryCharge);
      }
      if ($('#bAfterDisc', m)) $('#bAfterDisc', m).textContent = fmtMoney(t2.subtotal - t2.totalDiscount);
      if ($('#bTotalVal', m)) $('#bTotalVal', m).textContent = fmtMoney(t2.total);
      // payment step reads `total` from this object
      return t2;
    };
    if ($('#bDeliveryCharge', m)) {
      if (!posState.deliveryCharge) {
        const def = DB.defaultDeliveryCharge('delivery');
        if (def > 0) { $('#bDeliveryCharge', m).value = def; syncCharge(def); }
      }
      if (window.easyNumber) {
        window.easyNumber($('#bDeliveryCharge', m), {
          min: () => Math.max(0, +(DB.settings().deliveryChargeMin || 0)),
          max: () => { const st = DB.settings(); return Math.max(+(st.deliveryChargeMin || 0), +(st.deliveryChargeMax || 5000)); },
          onChange: (v) => { posState.deliveryCharge = v; syncCharge(v); }
        });
      } else {
        $('#bDeliveryCharge', m).oninput = e => syncCharge(e.target.value);
      }
      $('#bDeliveryCharge', m).onblur = e => { e.target.value = posState.deliveryCharge || ''; };
      $$('[data-dc]', m).forEach(b => b.onclick = () => {
        $('#bDeliveryCharge', m).value = b.dataset.dc;
        syncCharge(b.dataset.dc);
      });
    }

    // ===== CUSTOMER AUTO-SUGGEST =====
    const phoneInp = $('#bCustPhone', m);
    const nameInp  = $('#bCustName', m);
    const addrInp  = $('#bCustAddr', m);
    const loyNoInp = $('#bLoyaltyNo', m);
    const loyPctInp = $('#bLoyaltyPct', m);
    if (loyPctInp && window.easyNumber) window.easyNumber(loyPctInp, { min: 0, max: 100 });
    const loyActInp = $('#bLoyaltyActive', m);
    const phoneSug = $('#custSuggest', m);
    const nameSug  = $('#nameSuggest', m);
    const foundBadge = $('#custFoundBadge', m);

    const fillCustomer = (c) => {
      nameInp.value  = c.name || '';
      phoneInp.value = c.phone || '';
      if (addrInp)  addrInp.value  = c.address || '';
      if (loyNoInp) loyNoInp.value = c.loyaltyNo || '';
      if (loyPctInp) loyPctInp.value = c.loyaltyDiscountPercent || 0;
      if (loyActInp) loyActInp.checked = !!c.loyaltyActive;
      foundBadge.style.display = 'inline-block';
      foundBadge.textContent = '✅ EXISTING CUSTOMER';
      foundBadge.style.color = 'var(--success)';
      phoneSug.style.display = 'none';
      nameSug.style.display = 'none';
      toast(`Customer found: ${c.name}`, 'success');
      /* purana baqi — customer milte hi (booking form me) RED alert */
      if (typeof posState._showPrevBalance === 'function' && c && c.id && c.id !== 'cu1') {
        try { posState._showPrevBalance(c.id); } catch (e) {}
      }
      // Highlight all filled fields briefly
      [phoneInp, nameInp, addrInp].forEach(el => {
        if (!el) return;
        el.style.transition = 'background 0.3s';
        el.style.background = '#d1fae5';
        setTimeout(() => { el.style.background = ''; }, 1200);
      });
    };

    const renderSuggestions = (container, matches, query) => {
      if (!matches.length) { container.style.display = 'none'; return; }
      const highlight = (text, q) => {
        if (!q) return escapeHtml(text);
        const i = String(text).toLowerCase().indexOf(q.toLowerCase());
        if (i < 0) return escapeHtml(text);
        return escapeHtml(text.substring(0,i)) + '<b style="background:#fde68a;">' + escapeHtml(text.substring(i, i+q.length)) + '</b>' + escapeHtml(text.substring(i+q.length));
      };
      container.innerHTML = matches.slice(0, 8).map(c => {
        const orderCount = DB.all('orders').filter(o => o.customerId === c.id).length;
        return `<div class="cust-sg" data-id="${c.id}" style="padding:10px 14px;border-bottom:1px solid var(--border);cursor:pointer;display:flex;align-items:center;gap:10px;">
          <div style="width:34px;height:34px;border-radius:50%;background:var(--primary-light);display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--primary);">${(c.name||'?').charAt(0).toUpperCase()}</div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:13px;">${highlight(c.name||'-', query)}</div>
            <div style="font-size:11px;color:var(--text-soft);">${highlight(c.phone||'no phone', query)}${c.loyaltyActive?` • ⭐ ${escapeHtml(c.loyaltyNo)}`:''}${orderCount?` • ${orderCount} orders`:' • new'}</div>
          </div>
          ${c.loyaltyActive?`<span class="badge paid" style="font-size:10px;">${c.loyaltyDiscountPercent}%</span>`:''}
        </div>`;
      }).join('');
      container.style.display = 'block';
      container.querySelectorAll('.cust-sg').forEach(row => {
        row.addEventListener('mouseenter', () => row.style.background = 'var(--surface-alt)');
        row.addEventListener('mouseleave', () => row.style.background = 'transparent');
        row.onclick = () => {
          const c = DB.get('customers', row.dataset.id);
          if (c) {
            posState.customerId = c.id;
            fillCustomer(c);
          }
        };
      });
    };

    const searchByPhone = (q) => {
      if (!q || q.length < 2) { phoneSug.style.display = 'none'; foundBadge.style.display='none'; return; }
      const cleanQ = q.replace(/[^\d]/g, '');
      const customers = DB.all('customers').filter(c => c.id !== 'cu1');
      const matches = customers.filter(c => {
        const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
        return cleanPhone.includes(cleanQ) && cleanQ.length >= 2;
      });
      // Check for exact phone match
      const exact = matches.find(c => (c.phone||'').replace(/[^\d]/g,'') === cleanQ);
      if (exact && cleanQ.length >= 7) {
        // Auto-fill if exact phone match (or close to complete number)
        posState.customerId = exact.id;
        fillCustomer(exact);
        return;
      }
      renderSuggestions(phoneSug, matches, q);
    };

    const searchByName = (q) => {
      if (!q || q.length < 2) { nameSug.style.display = 'none'; return; }
      const ql = q.toLowerCase();
      const customers = DB.all('customers').filter(c => c.id !== 'cu1');
      const matches = customers.filter(c => (c.name||'').toLowerCase().includes(ql));
      renderSuggestions(nameSug, matches, q);
    };

    phoneInp.addEventListener('input', (e) => {
      foundBadge.style.display = 'none';
      searchByPhone(e.target.value);
    });
    phoneInp.addEventListener('focus', (e) => {
      if (e.target.value.length >= 2) searchByPhone(e.target.value);
    });
    nameInp.addEventListener('input', (e) => {
      foundBadge.style.display = 'none';
      searchByName(e.target.value);
    });
    nameInp.addEventListener('focus', (e) => {
      if (e.target.value.length >= 2) searchByName(e.target.value);
    });

    // Hide suggestions when clicking outside
    document.addEventListener('click', (e) => {
      if (!phoneInp.contains(e.target) && !phoneSug.contains(e.target)) phoneSug.style.display = 'none';
      if (!nameInp.contains(e.target) && !nameSug.contains(e.target)) nameSug.style.display = 'none';
    }, { once: true });

    // Pre-show badge if pre-selected customer is real
    if (cust && cust.id !== 'cu1' && cust.name && cust.name !== 'Walk-in Customer') {
      foundBadge.style.display = 'inline-block';
    }

    /* ---- PURANA BAQI: jab customer mile to us ka khula balance dikhao ---- */
    const prevBanner = $('#prevBalBanner', m);
    const showPrevBalance = (customerId) => {
      if (!prevBanner) return;
      const bal = (typeof customerOpenBalance === 'function') ? customerOpenBalance(customerId) : 0;
      const _c = DB.get('customers', customerId) || {};
      const _ob = (typeof DB.customerOpeningBalance === 'function') ? DB.customerOpeningBalance(customerId) : 0;
      if (bal > 0) {
        $('#prevBalTxt', m).textContent = `${_c.name || 'Customer'} ka PURANA BAQI ${fmtMoney(bal)} hai`;
        const _note = $('#prevBalNote', m);
        if (_note) _note.innerHTML = `Register/paper wala baqi: <b>${fmtMoney(_ob)}</b>` + (bal - _ob > 0 ? ` • Pichli invoices ka baqi: <b>${fmtMoney(bal - _ob)}</b>` : '') + `<br>Customer ko batayein — invoice ke grand total me shamil ho sakta hai.`;
        prevBanner.style.display = 'block';
        const addBtn = $('#addPrevBalBtn', m);
        if (addBtn) addBtn.onclick = () => {
          posState.prevBalance = bal;
          if (typeof toast === 'function') toast(`Purana baqi ${fmtMoney(bal)} invoice me add ho gaya`, 'success');
          prevBanner.style.display = 'none';
        };
      } else {
        prevBanner.style.display = 'none';
      }
    };
    if (posState.customerId && posState.customerId !== 'cu1') showPrevBalance(posState.customerId);
    posState._showPrevBalance = showPrevBalance;
    // customer badle to dobara check
    const _origFill = fillCustomer;
    fillCustomer.__showBal = true;
    [phoneInp, nameInp].forEach(inp => inp.addEventListener('change', () => {
      setTimeout(() => showPrevBalance(posState.customerId), 150);
    }));

    /* purana baqi — manual input booking form me bhi (optional) */
    const pbInput = $('#bPrevBalance', m);
    if (pbInput && window.easyNumber) {
      window.easyNumber(pbInput, { min: 0, onChange: (v) => { posState.prevBalance = v; } });
    }

    // ===== END CUSTOMER AUTO-SUGGEST =====

    // bind days → date
    const setDate = (days) => {
      $('#bDeliveryDate', m).value = isoDay(new Date(Date.now()+days*86400000));
    };
    $('#bDeliveryDays', m).onchange = (e) => {
      if (e.target.value !== 'custom') setDate(+e.target.value);
    };
    $('#genLoyaltyBtn', m).onclick = () => {
      $('#bLoyaltyNo', m).value = DB.nextLoyaltyNumber();
      if (+$('#bLoyaltyPct', m).value === 0) $('#bLoyaltyPct', m).value = DB.settings().defaultLoyaltyDiscountPercent || 10;
      $('#bLoyaltyActive', m).checked = true;
      toast('Loyalty number generated','success');
    };
    $('#cancelBtn', m).onclick = closeModal;
    $('#nextBtn', m).onclick = () => {
      const name = $('#bCustName', m).value.trim();
      const phone = $('#bCustPhone', m).value.trim();
      if (!name) { toast('Customer name required','error'); return; }
      /* Contact number ab OPTIONAL — bohat customers number nahi dete */

      // pickup & delivery charges (kept outside the discount)
      if ($('#bDeliveryCharge', m)) syncCharge($('#bDeliveryCharge', m).value);

      // Save / update customer
      let customer = phone
        ? DB.all('customers').find(c => c.phone === phone && c.id !== 'cu1')
        : DB.all('customers').find(c => c.id !== 'cu1' && (c.name || '').toLowerCase() === name.toLowerCase());
      const custData = {
        name, phone,
        address: $('#bCustAddr', m).value.trim(),
        loyaltyNo: $('#bLoyaltyNo', m).value.trim(),
        loyaltyDiscountPercent: Math.max(0, +$('#bLoyaltyPct', m).value || 0),
        loyaltyActive: $('#bLoyaltyActive', m).checked
      };
      if (customer) customer = DB.update('customers', customer.id, custData);
      else customer = DB.insert('customers', custData);
      posState.customerId = customer.id;

      const deliveryTypeEl = m.querySelector('input[name="bDelType"]:checked');
      /* Backdate (admin) — invoice ki tareekh purani ho sakti hai */
      const backEl = $('#bBackDate', m);
      const backDate = backEl && backEl.value ? backEl.value : null;
      const orderMeta = {
        deliveryDate: $('#bDeliveryDate', m).value,
        deliveryType: deliveryTypeEl ? deliveryTypeEl.value : 'hanger',
        notes: $('#bNotes', m).value.trim(),
        bookingDate: backDate || bookingDateIso,
        backdated: !!backDate
      };
      closeModal();
      openPaymentDialog(orderMeta);
    };
  }});
}

/* ===== PAYMENT (Step 2) ===== */
function openPaymentDialog(orderMeta) {
  const tot = calcCartTotals();
  const cust = DB.get('customers', posState.customerId);

  const html = `
    <h3>💳 Payment</h3>
    <p class="sub">Customer: <b>${escapeHtml(cust.name)}</b> • ${escapeHtml(cust.phone||'')}</p>

    <!-- Payment type tabs -->
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:14px;">
      <button class="pay-tab active" data-type="paid">💵 Pay Now (Full)</button>
      <button class="pay-tab" data-type="advance">🟢 Advance Payment</button>
      <button class="pay-tab" data-type="partial">🟡 Partial Payment</button>
      <button class="pay-tab" data-type="credit">📋 Credit (Pay on Delivery)</button>
    </div>

    ${tot.deliveryCharge > 0 ? `
    <div style="display:flex;justify-content:space-between;font-size:12.5px;background:#fff7ed;border:1px dashed #f59e0b;border-radius:8px;padding:8px 10px;margin-bottom:10px;color:#92400e;font-weight:700;">
      <span>🚚 ${escapeHtml(DB.deliveryChargeLabel())}</span><span>${fmtMoney(tot.deliveryCharge)}</span>
    </div>` : ''}

    ${tot.prevBalance > 0 ? `
    <div style="background:#fee2e2;border:1px dashed #ef4444;border-radius:8px;padding:10px;margin-bottom:10px;font-size:12.5px;color:#991b1b;">
      <div style="display:flex;justify-content:space-between;font-weight:700;"><span>🧾 Aaj ka bill</span><span>${fmtMoney(tot.currentBill)}</span></div>
      <div style="display:flex;justify-content:space-between;font-weight:700;"><span>📋 Purana baqi</span><span>+ ${fmtMoney(tot.prevBalance)}</span></div>
      <div style="display:flex;justify-content:space-between;font-weight:800;border-top:1px solid #fca5a5;margin-top:4px;padding-top:4px;"><span>Kul total</span><span>${fmtMoney(tot.total)}</span></div>
    </div>` : ''}

    <div id="advanceHelper" style="display:none;background:#dcfce7;border-left:4px solid var(--success);padding:10px 12px;border-radius:8px;margin-bottom:12px;font-size:13px;">
      🟢 <b>Advance Payment:</b> Customer is paying a partial amount upfront, remaining will be collected on delivery. Set the advance amount below.
      <div style="display:flex;gap:6px;margin-top:8px;">
        <button class="btn btn-secondary btn-sm" data-adv="100">Rs. 100</button>
        <button class="btn btn-secondary btn-sm" data-adv="200">Rs. 200</button>
        <button class="btn btn-secondary btn-sm" data-adv="500">Rs. 500</button>
        <button class="btn btn-secondary btn-sm" data-adv="1000">Rs. 1000</button>
        <button class="btn btn-secondary btn-sm" data-adv="half">50% (${fmtMoney(Math.round(tot.total/2))})</button>
      </div>
    </div>

    <div class="form-row">
      <div class="field">
        <label>Payment Method</label>
        <select id="payMethod">
          <option value="cash">💵 Cash</option>
          <option value="card">💳 Card</option>
          <option value="bank">🏦 Bank Transfer</option>
          <option value="online">📱 JazzCash/Easypaisa</option>
          <option value="credit">📋 Credit (Pay on Delivery)</option>
        </select>
      </div>
      <div class="field">
        <label>Initial Order Status</label>
        <select id="payStatus">
          <option value="pending" selected>⏳ Pending</option>
          <option value="washing">🌀 Washing</option>
          <option value="ironing">🧺 Press (Ironing)</option>
          <option value="ready">✅ Ready</option>
          <option value="delivered">📦 Delivered</option>
        </select>
      </div>
    </div>

    <div class="form-row">
      <div class="field">
        <label>Total Amount</label>
        <input type="text" value="${fmtMoney(tot.total)}" readonly style="font-weight:700;font-size:16px;background:var(--primary-light);"/>
      </div>
      <div class="field">
        <label id="paidLbl">Amount Received Now</label>
        <input type="text" inputmode="numeric" pattern="[0-9]*" id="paidInput" value="${Math.round(tot.total)}" placeholder="0" autocomplete="off"
               style="font-size:16px;font-weight:700;text-align:right;"/>
      </div>
    </div>
    <div class="form-row cols-1" style="${DB.currentUser().role === 'admin' ? '' : 'display:none;'}">
      <div class="field">
        <label>🔙 Backdate Order <span style="font-weight:normal;color:#64748b;">(Optional - Leaves current date/time if empty)</span></label>
        <input type="datetime-local" id="backdateInput" />
      </div>
    </div>

    <div id="dueLine" style="padding:12px;background:var(--surface-alt);border-radius:8px;margin-bottom:10px;font-weight:600;text-align:center;font-size:15px;"></div>

    <div class="modal-footer">
      <button class="btn btn-ghost" id="backBtn">← Back</button>
      <button class="btn btn-success" id="confirmBtn">✅ Save & Print Invoice</button>
    </div>
  `;
  openModal(html, { large: true, onOpen(m) {
    let currentType = 'paid';
    const tabs = $$('.pay-tab', m);
    tabs.forEach(tb => tb.onclick = () => {
      tabs.forEach(x => x.classList.remove('active'));
      tb.classList.add('active');
      currentType = tb.dataset.type;
      $('#advanceHelper', m).style.display = currentType === 'advance' ? 'block' : 'none';
      if (currentType === 'paid')    { $('#paidInput', m).value = Math.round(tot.total); $('#payMethod', m).value = 'cash'; $('#paidLbl', m).textContent = 'Amount Received'; }
      if (currentType === 'advance') { $('#paidInput', m).value = ''; $('#payMethod', m).value = 'cash'; $('#paidLbl', m).textContent = '🟢 Advance Amount'; }
      if (currentType === 'partial') { $('#paidInput', m).value = ''; $('#payMethod', m).value = 'cash'; $('#paidLbl', m).textContent = '🟡 Partial Amount'; }
      if (currentType === 'credit')  { $('#paidInput', m).value = 0; $('#payMethod', m).value = 'credit'; $('#paidLbl', m).textContent = 'Amount Received (0 = Credit)'; }
      updateDue();
    });

    // Advance quick buttons
    $$('[data-adv]', m).forEach(b => b.onclick = () => {
      const v = b.dataset.adv;
      if (v === 'half') $('#paidInput', m).value = Math.round(tot.total/2);
      else $('#paidInput', m).value = Math.min(tot.total, +v);
      updateDue();
    });

    if (window.easyNumber) window.easyNumber($('#paidInput', m), {
      min: 0,
      max: () => Math.round(tot.total * 100) / 100,
      onChange: () => updateDue()
    });

    const updateDue = () => {
      const paid = Math.max(0, +$('#paidInput', m).value || 0);
      const due = tot.total - paid;
      let html;
      if (paid <= 0)                          html = `<span style="color:var(--warning);">📋 Koi payment nahi mili — poora ${fmtMoney(tot.total)} delivery par (Credit)</span>`;
      else if (currentType === 'advance' && due > 0) html = `🟢 Advance Received: <b style="color:var(--success);">${fmtMoney(paid)}</b> • Balance on delivery: <b style="color:var(--danger);">${fmtMoney(due)}</b>`;
      else if (due > 0)                       html = `Due Amount: <span style="color:var(--danger);">${fmtMoney(due)}</span>`;
      else if (due < 0)                       html = `Change to Return: <span style="color:var(--success);">${fmtMoney(Math.abs(due))}</span>`;
      else                                    html = `✅ Fully Paid`;
      $('#dueLine', m).innerHTML = html;
    };
    updateDue();
    $('#paidInput', m).oninput = updateDue;

    $('#backBtn', m).onclick = () => { closeModal(); openBookingForm(); };

    $('#confirmBtn', m).onclick = () => {
      const paid = Math.max(0, +$('#paidInput', m).value || 0);
      const actualPaid = Math.min(tot.total, paid);
      const due = Math.max(0, tot.total - actualPaid);
      // Determine paymentType label
      let paymentType = 'paid';
      if (actualPaid === 0) paymentType = 'credit';
      else if (actualPaid < tot.total) paymentType = (currentType === 'advance') ? 'advance' : 'partial';

      const order = {
        invoiceNo: DB.nextInvoiceNumber(),
        items: posState.cart.map(i => ({ ...i, lineTotal: i.price * i.qty })),
        customerId: posState.customerId,
        subtotal: tot.subtotal,
        discount: tot.totalDiscount,
        manualDiscount: tot.manualDiscount,
        loyaltyDiscount: tot.loyaltyDiscount,
        loyaltyPercent: tot.loyaltyPercent,
        discountType: posState.discountType,
        discountValue: posState.discountValue,
        tax: tot.tax,
        deliveryCharge: tot.deliveryCharge,          // charged AFTER discount
        deliveryChargeLabel: DB.deliveryChargeLabel(),
        total: tot.total,
        currentBill: tot.currentBill,                 // is invoice ka apna bill
        prevBalance: tot.prevBalance,                 // purana baqi (register se) is invoice me add hua
        prevBalanceSource: tot.prevBalance > 0 ? 'manual/carry-forward' : '',
        paid: actualPaid,
        /* createdAt: backdate (agar admin ne di) ⊃ purani tareekh, warna aaj */
        createdAt: (() => {
          const bd = $('#backdateInput', m) ? $('#backdateInput', m).value : '';
          if (bd) return new Date(bd).toISOString();
          if (orderMeta.backdated && orderMeta.bookingDate) return new Date(orderMeta.bookingDate + 'T' + new Date().toTimeString().slice(0,8)).toISOString();
          return new Date().toISOString();
        })(),
        due,
        advance: paymentType === 'advance' ? actualPaid : 0,
        paymentType,
        isCredit: actualPaid === 0,
        status: $('#payStatus', m).value,
        paymentMethod: $('#payMethod', m).value,
        deliveryDate: orderMeta.deliveryDate,
        deliveryType: orderMeta.deliveryType,
        bookingDate: orderMeta.bookingDate,
        notes: orderMeta.notes,
        cashierId: DB.currentUser().id,
        cashierUsername: DB.currentUser().username,
        cashierName: DB.currentUser().name,
        branchId: (typeof getActiveBranchId === 'function') ? getActiveBranchId() : 'main'
      };
      const saved = DB.insert('orders', order);
      // Auto-deduct hangers & shoppers from inventory
      if (typeof autoDeductInventory === 'function') {
        try {
          const alerts = autoDeductInventory(saved);
          if (typeof showLowStockAlert === 'function' && alerts.length) showLowStockAlert(alerts);
        } catch(e) { console.warn('Inventory auto-deduct failed:', e); }
      }
      posState.cart = []; posState.discountValue = 0; posState.deliveryCharge = 0; posState.customerId = 'cu1'; posState.prevBalance = 0;
      try { if (window.POS_DRAFT) window.POS_DRAFT.clear(); } catch (e) {}
      closeModal();
      toast('Order booked successfully!', 'success');
      openInvoice(saved.id);
    };
  }});
}

/* ===== QUICK ADD ===== */
function openQuickAdd() {
  const html = `
    <h3>Quick Add Custom Item</h3>
    <p class="sub">Add an unlisted item directly to this sale.</p>
    <div class="form-row">
      <div class="field"><label>Item Name</label><input id="qName" placeholder="e.g. Special Cleaning"/></div>
      <div class="field"><label>Price</label><input type="number" id="qPrice" placeholder="0"/></div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancelBtn">Cancel</button>
      <button class="btn btn-primary" id="addBtn">Add to Cart</button>
    </div>
  `;
  openModal(html, { onOpen(m) {
    $('#cancelBtn', m).onclick = closeModal;
    $('#addBtn', m).onclick = () => {
      const name = $('#qName', m).value.trim();
      const price = +$('#qPrice', m).value;
      if (!name || price <= 0) { toast('Enter name & price','error'); return; }
      posState.cart.push({ productId: 'custom_'+Date.now(), name, image:'🧺', price, qty:1 });
      closeModal(); renderCart();
    };
  }});
}

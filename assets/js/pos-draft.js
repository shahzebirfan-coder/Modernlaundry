/* ============================================================
   POS DRAFT — booking ke doran kuch bhi zaya na ho
   ------------------------------------------------------------
   Client: "order book karte waqt cloud sync ki wajah se page refresh ho jata
   hai aur saari booking wapas hat jati hai — dobara likhne me mushkil hoti hai."

   Yeh file teen cheezein karti hai:

   1) DRAFT AUTOSAVE  — cart / customer / discount / delivery charge / search har
      tabdeeli par localStorage me (debounced 250ms). Refresh, crash, power cut
      — sab ke baad wapas waisa hi milta hai.

   2) REFRESH GUARD  — jab tak POS par cart bhara hai, cloud sync ki wajah se
      page apne aap reload NAHI hoga. Sirf ek toast: "☁️ Naya data aa gaya…".
      User khud jab chahay refresh kare — tab bhi draft bacha hua milta hai.

   3) STALE-ITEM SANITISER — restore ke waqt agar koi product delete ho chuka ho
      ya rate badal gaya ho to cart na tootay (purana rate hi rahe, jaisa
      cashier ne dekha tha).

   Data safety: yeh sirf UI draft hai (localStorage), DB tables bilkul nahi
   chhuye jate. Booking hone par draft khud saaf ho jata hai.
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'mdc_pos_draft_v1';
  var MAX_AGE_MS = 12 * 60 * 60 * 1000;      /* 12 ghante se purana draft ignore */

  function ls() { try { return window.localStorage; } catch (e) { return null; } }

  function state() {
    /* posState top-level `let` hai (window par nahi) — dono taraf dekho + cache */
    try { if (typeof posState !== 'undefined' && posState) return posState; } catch (e) {}
    try { if (typeof window !== 'undefined' && window.posState) return window.posState; } catch (e) {}
    return null;
  }

  /* ---------- draft save (debounced) ---------- */
  var _t = null;
  function saveNow() {
    var st = ls(), s = state();
    if (!st || !s) return;
    try {
      if (!s.cart || !s.cart.length) {
        /* khali cart = draft khatam (jhooti purani cheez na rahe) */
        st.removeItem(KEY);
        if (typeof window.updatePosDraftPill === 'function') window.updatePosDraftPill();
        return;
      }
      st.setItem(KEY, JSON.stringify({
        v: 1,
        at: Date.now(),
        cart: s.cart,
        customerId: s.customerId || 'cu1',
        discountType: s.discountType || 'fixed',
        discountValue: +s.discountValue || 0,
        deliveryCharge: +s.deliveryCharge || 0,
        prevBalance: +s.prevBalance || 0,
        activeCategory: s.activeCategory || 'all',
        search: s.search || ''
      }));
      if (typeof window.updatePosDraftPill === 'function') window.updatePosDraftPill();
    } catch (e) {
      /* localStorage bhar gaya (QuotaExceeded) — chup-chaap ignore, app na ruke */
      try { console.warn('[pos-draft] save skip:', e && e.message); } catch (e2) {}
    }
  }
  function save() {
    clearTimeout(_t);
    _t = setTimeout(saveNow, 250);
  }

  function clear() {
    var st = ls();
    try { if (st) st.removeItem(KEY); } catch (e) {}
    if (typeof window.updatePosDraftPill === 'function') window.updatePosDraftPill();
  }

  function read() {
    var st = ls();
    if (!st) return null;
    try {
      var raw = st.getItem(KEY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || !d.cart || !d.cart.length) return null;
      if (d.at && (Date.now() - d.at) > MAX_AGE_MS) { st.removeItem(KEY); return null; }
      return d;
    } catch (e) { return null; }
  }

  /* ---------- stale items saaf karo (product delete / rate change) ---------- */
  function sanitise(d) {
    var DBref = null;
    try { DBref = (typeof DB !== 'undefined' && DB) ? DB : window.DB; } catch (e) { DBref = window.DB; }
    if (!d || !d.cart) return d;
    var out = [], removed = [];
    d.cart.forEach(function (it) {
      if (!it || !it.productId) return;
      var p = DBref && DBref.get ? DBref.get('products', it.productId) : null;
      if (!p) { removed.push(it.name || it.productId); return; }
      out.push({
        productId: it.productId,
        name: p.name || it.name,
        image: p.image || it.image,
        /* purana rate hi rakhein — cashier ne jo dekha tha wohi bill ho */
        price: (it.price != null ? +it.price : +p.price),
        originalPrice: (it.originalPrice != null ? +it.originalPrice : +p.price),
        qty: Math.max(1, parseInt(it.qty, 10) || 1),
        pieces: (it.pieces != null ? +it.pieces
                 : ((DBref && DBref.piecesPerUnit) ? DBref.piecesPerUnit(p) : 1))
      });
    });
    d.cart = out;
    d.removed = removed;
    /* customer delete ho gaya? → walk-in */
    var cust = DBref && DBref.get ? DBref.get('customers', d.customerId) : null;
    if (d.customerId && d.customerId !== 'cu1' && !cust) d.customerId = 'cu1';
    return d;
  }

  /* ---------- restore (page banne ke foran baad) ---------- */
  function restore() {
    var s = state();
    if (!s) return null;
    var d = sanitise(read());
    if (!d || !d.cart.length) { clear(); return null; }
    s.cart = d.cart;
    s.customerId = d.customerId || 'cu1';
    s.discountType = d.discountType || 'fixed';
    s.discountValue = +d.discountValue || 0;
    s.deliveryCharge = +d.deliveryCharge || 0;
    s.prevBalance = +d.prevBalance || 0;
    if (d.activeCategory) s.activeCategory = d.activeCategory;
    if (typeof d.search === 'string') s.search = d.search;
    if (typeof window.updatePosDraftPill === 'function') window.updatePosDraftPill();
    return d;
  }

  /* ---------- user ko dikhao ke draft me kya hai ---------- */
  function describe() {
    var d = read();
    if (!d) return '';
    var pcs = d.cart.reduce(function (a, i) { return a + (i.qty || 0); }, 0);
    return d.cart.length + ' item' + (d.cart.length > 1 ? 's' : '') + ' • ' + pcs + ' qty';
  }

  /* ---------- "Draft wapas milega" pill (refresh guard ke liye) ---------- */
  window.updatePosDraftPill = function () {
    try {
      var el = document.getElementById('posDraftPill');
      if (!el) return;
      var d = read();
      if (!d) { el.style.display = 'none'; return; }
      el.style.display = 'inline-flex';
      el.textContent = '💾 Draft mehfooz — ' + describe();
      el.title = 'Page refresh ho jaye to bhi yeh booking wapas milegi. ' +
                 'Naya customer: pehle cart clear karein ya book karein.';
    } catch (e) {}
  };

  /* ---------- cloud sync se pehle pooch (refresh guard ka hissa) ---------- */
  function hasUnsavedWork() {
    var s = state();
    if (s && s.cart && s.cart.length) return true;
    if (read()) return true;
    return false;
  }

  window.POS_DRAFT = {
    KEY: KEY, save: save, saveNow: saveNow, clear: clear, read: read,
    restore: restore, describe: describe, hasUnsavedWork: hasUnsavedWork
  };
})();

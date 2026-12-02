/* ============================================================
   AUTOFIT.JS — screen ke hisaab se khud adjust
   ============================================================
   Client: "ju screen size ho woh us mein fit ho jai" (laptop zoom, tablet, mobile).

   CSS (autofit.css) zyada kaam karti hai — ye file do cheezein karti hai jo CSS
   se mumkin nahi:
   1) Har table ke cell par us ka column label chipka deti hai — mobile par table
      card ban jati hai aur har value ke saath "Name / Phone / Amount" likha aata hai
      (warna number samajh nahi aate ke kis cheez ka hai).
   2) Mobile browser ki asli height (100vh ka masla) — address bar ke saath
      `--app-vh` set karti hai, taake POS/tabbar screen se bahar na jaye.
   3) Zoom / rotate / resize par sab kuch dobara naap kar theek karti hai.
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 1) TABLES → mobile cards ke liye labels ---------- */
  function labelTables(root) {
    try {
      const scope = root || document;
      const tables = scope.querySelectorAll('table.tbl:not([data-af-labeled])');
      tables.forEach(tbl => {
        const heads = Array.from(tbl.querySelectorAll('thead th')).map(th =>
          (th.textContent || '').replace(/\s+/g, ' ').trim());
        if (!heads.length) return;
        tbl.querySelectorAll('tbody tr').forEach(tr => {
          const cells = tr.querySelectorAll('td');
          /* colspan wali "empty" row ko chhorein */
          if (cells.length === 1 && cells[0].hasAttribute('colspan')) return;
          cells.forEach((td, i) => {
            if (td.hasAttribute('data-label')) return;
            const lbl = heads[i] || '';
            if (lbl) td.setAttribute('data-label', lbl.replace(/[^\w\s&/().#-]/g, '').trim() || lbl);
          });
        });
        tbl.setAttribute('data-af-labeled', '1');
      });
    } catch (e) {}
  }

  /* ---------- 2) mobile ki asli height ---------- */
  function setRealVh() {
    try {
      const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0;
      if (h) document.documentElement.style.setProperty('--app-vh', (h * 0.01) + 'px');
    } catch (e) {}
  }

  /* ---------- 3) zoom / resize / rotate ---------- */
  let rafId = null;
  function refit() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      setRealVh();
      labelTables(document);
      try {
        document.documentElement.setAttribute('data-af-w', String(window.innerWidth || 0));
        /* screen mode sirf debugging/QA ke liye (CSS se koi taluq nahi) */
        const w = window.innerWidth || 0;
        document.documentElement.setAttribute('data-af-mode',
          w < 400 ? 'xs-phone' : w < 600 ? 'phone' : w < 900 ? 'tablet' : w < 1280 ? 'laptop' : w < 1800 ? 'desktop' : 'big');
      } catch (e) {}
    });
  }

  window.addEventListener('resize', refit, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(refit, 250), { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', refit, { passive: true });
  }
  document.addEventListener('DOMContentLoaded', refit);
  window.addEventListener('load', refit);
  setTimeout(refit, 400);
  setTimeout(refit, 1200);

  /* ---------- 4) har page render ke baad labels dobara ----------
     POS/tables har navigation par naye DOM me aati hain, is liye app.go ko wrap
     karte hain (aur ek halka observer bhi — jo bhi pehle chale). */
  function hookRouter() {
    try {
      if (typeof app === 'undefined' || !app.go || app.go.__afHooked) return false;
      const orig = app.go.bind(app);
      app.go = function (page) {
        const out = orig(page);
        setTimeout(() => { labelTables(document); setRealVh(); }, 60);
        return out;
      };
      app.go.__afHooked = true;
      return true;
    } catch (e) { return false; }
  }
  if (!hookRouter()) {
    /* app.js baad me load ho sakti hai — 3 dafa koshish */
    let tries = 0;
    const t = setInterval(() => { tries++; if (hookRouter() || tries > 20) clearInterval(t); }, 300);
  }

  /* observer: modal/table khulne par bhi labels lag jayen */
  try {
    const mo = new MutationObserver(() => {
      clearTimeout(mo._t);
      mo._t = setTimeout(() => labelTables(document), 120);
    });
    mo.observe(document.body, { childList: true, subtree: true });
  } catch (e) {}

  /* QA/debug ke liye */
  window.AUTOFIT = {
    refit,
    labels: () => labelTables(document),
    mode: () => document.documentElement.getAttribute('data-af-mode'),
    size: () => ({ w: window.innerWidth, h: window.innerHeight, vh: (window.visualViewport || {}).height || null })
  };
})();

/* ============================================================
   WHATSAPP CLOUD API — invoice PDF seedha customer ke WhatsApp par
   ------------------------------------------------------------
   Client: "PDF downloads me jati hai, phir mujhe WhatsApp me attach karni parti hai —
            kya khud customer ke number par chali jaye?"

   Haan — lekin sirf Meta ke **WhatsApp Business Cloud API** se. Browser apni marzi se
   kisi ke WhatsApp par file nahi bhej sakta (warna duniya bhar me spam hota).
   Cloud API se:
      1. PDF media upload  → media id
      2. message send      → customer ko document (PDF) chala jata hai
   Dono calls https://graph.facebook.com par jati hain.

   Zaroorat (ek dafa ka kaam, client ke naam par):
      • Meta Business account + business verification
      • Ek phone number jo WhatsApp Business par ho (naya ya mojooda)
      • Permanent access token (System User)
      • Ek approved TEMPLATE (document header ke sath) — kyunke customer ne
        message na kiya ho to 24 ghante se bahar sirf template bhej sakte hain
      • Billing method (Pakistan: utility ~$0.0150 ≈ Rs 4.2 per message, Oct 2026)

   Is module ka kaam: jo bhi config Settings me daali jaye, us se bhejna.
   Config na ho / fail ho → chup-chaap purana manual flow (download + wa.me) chal jata hai.
   ============================================================ */
(function () {
  'use strict';

  var GRAPH = 'https://graph.facebook.com/v21.0';

  function db() { try { return (typeof DB !== 'undefined' && DB) ? DB : (window.DB || null); } catch (e) { return null; } }

  function cfg() {
    var s = {};
    try { s = (db() && db().settings()) || {}; } catch (e) {}
    var w = s.waCloud || {};
    return {
      phoneId:   String(w.phoneId || '').trim(),
      token:     String(w.token || '').trim(),
      template:  String(w.template || '').trim(),
      lang:      String(w.lang || 'en').trim() || 'en',
      caption:   String(w.caption || '').trim(),
      proxyUrl:  String(w.proxyUrl || '').trim(),
      enabled:   w.enabled === true,
      apiVersion: String(w.apiVersion || 'v21.0').trim()
    };
  }

  /* config poora hai? (bina token/phoneId kuch nahi bhej sakte) */
  function ready() {
    var c = cfg();
    return !!(c.enabled && c.phoneId && c.token);
  }

  function base(c) { return 'https://graph.facebook.com/' + (c.apiVersion || 'v21.0'); }
  function endpoint(c, path) { return (c.proxyUrl || base(c)) + path; }

  /* 0300-1234567 → 923001234567 (Cloud API ko country code chahiye, + nahi) */
  function toWaNumber(phone) {
    var p = String(phone || '').replace(/[^\d+]/g, '');
    if (p.charAt(0) === '+') p = p.substring(1);
    if (p.slice(0, 4) === '0092') p = '92' + p.slice(4);              /* 0092-300-… */
    else if (p.charAt(0) === '0' && p.length === 11) p = '92' + p.substring(1);  /* 0300-1234567 */
    else if (p.charAt(0) === '0' && p.length === 12) p = p.substring(1);
    return p.replace(/\D/g, '');
  }

  function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /* Meta ka error body → insani zaban (client ke liye) */
  function humanError(status, body, stage) {
    var e = (body && (body.error || body)) || {};
    var msg = e.message || (typeof body === 'string' ? body : '') || ('HTTP ' + status);
    var code = e.code || status;
    var hint = '';
    if (code === 190 || /access token|session has expired/i.test(msg)) {
      hint = 'Access token ghalat ya expire ho gaya — Settings → WhatsApp Direct me naya token daalein';
    } else if (code === 100 || /Unsupported|unknown path/i.test(msg)) {
      hint = 'Phone Number ID ghalat hai — Meta dashboard → WhatsApp → API Setup se copy karein';
    } else if (code === 131030 || /not in allowed list/i.test(msg)) {
      hint = 'Test number sirf un numbers ko bhejta hai jo Meta me add kiye hain — pehle number add karein';
    } else if (code === 131047 || /re-?engagement|24 ?hour/i.test(msg)) {
      hint = 'Customer ne 24 ghante me message nahi kiya — is liye TEMPLATE lazmi hai (Settings me template name daalein)';
    } else if (code === 131053 || /media/i.test(msg) && /upload/i.test(msg)) {
      hint = 'PDF upload nahi ho saki — internet slow ho sakta hai, dobara koshish karein';
    } else if (code === 132000 || code === 132001 || /template/i.test(msg)) {
      hint = 'Template ka naam/zaban ghalat hai ya approve nahi hua — Meta → Message Templates check karein';
    } else if (/Failed to fetch|NetworkError|CORS/i.test(msg)) {
      hint = 'Browser ne Meta ko request nahi jane di (network/CORS) — PDF download raasta khud chal jayega';
    } else if (code === 131026) {
      hint = 'Yeh number WhatsApp par nahi hai';
    }
    return { ok: false, code: code, message: msg, hint: hint, stage: stage || '' };
  }

  /* ---- 1. PDF upload → media id ---- */
  function uploadMedia(c, blobOrFile, fileName) {
    var fd = new FormData();
    fd.append('messaging_product', 'whatsapp');
    fd.append('type', 'application/pdf');
    fd.append('file', blobOrFile, fileName || 'invoice.pdf');
    return fetch(endpoint(c, '/' + c.phoneId + '/media'), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token },
      body: fd
    }).then(function (r) {
      return r.text().then(function (t) {
        var b = null; try { b = JSON.parse(t); } catch (e) {}
        if (!r.ok) throw humanError(r.status, b || t, 'upload');
        if (!b || !b.id) throw humanError(r.status, b || t, 'upload');
        return b.id;
      });
    });
  }

  /* ---- 2a. document message (customer ne 24h me message kiya ho) ---- */
  function sendDocument(c, to, mediaId, fileName, caption) {
    var body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: to,
      type: 'document',
      document: {
        id: mediaId,
        filename: trunc(fileName || 'invoice.pdf', 240),
        caption: trunc(caption || '', 900)
      }
    };
    return post(c, body, 'send');
  }

  /* ---- 2b. approved template (document header) — 24h window se bahar ---- */
  function sendTemplate(c, to, mediaId, fileName, params) {
    var body = {
      messaging_product: 'whatsapp',
      to: to,
      type: 'template',
      template: {
        name: c.template,
        language: { code: c.lang },
        components: [
          {
            type: 'header',
            parameters: [{ type: 'document', document: { id: mediaId, filename: trunc(fileName || 'invoice.pdf', 240) } }]
          },
          {
            type: 'body',
            parameters: (params || []).map(function (v) { return { type: 'text', text: trunc(v, 250) }; })
          }
        ]
      }
    };
    return post(c, body, 'template');
  }

  function post(c, body, stage) {
    return fetch(endpoint(c, '/' + c.phoneId + '/messages'), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        var b = null; try { b = JSON.parse(t); } catch (e) {}
        if (!r.ok) throw humanError(r.status, b || t, stage);
        var id = (b && b.messages && b.messages[0] && b.messages[0].id) || '';
        return { ok: true, messageId: id, raw: b };
      });
    });
  }

  /* ---- MAIN: invoice PDF seedha customer ke WhatsApp par ---- */
  function sendInvoiceDirect(order, opts) {
    opts = opts || {};
    var c = cfg();
    if (!c.enabled) return Promise.resolve({ ok: false, skipped: true, reason: 'off', message: 'Direct sending band hai' });
    if (!c.phoneId || !c.token) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'config',
        message: 'Phone Number ID / Access Token nahi dale gaye', hint: 'Settings → WhatsApp Direct me daalein' });
    }

    var D = db();
    var customer = (D && D.get) ? (D.get('customers', order && order.customerId) || {}) : {};
    var to = toWaNumber(customer.phone);
    if (!to || to.length < 10) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'no-phone', message: 'Customer ka phone number nahi hai' });
    }

    /* PDF yahin banti hai — koi download nahi */
    var file = null, fileName = 'invoice.pdf', blob = null;
    try {
      if (!(window.MDC_PDF && window.MDC_PDF.buildInvoiceFile)) {
        return Promise.resolve({ ok: false, skipped: true, reason: 'no-engine', message: 'PDF engine load nahi hua' });
      }
      var built = window.MDC_PDF.buildInvoiceFile(order);
      file = built.file; fileName = built.fileName || 'invoice.pdf'; blob = built.blob;
    } catch (e) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'build', message: 'PDF nahi ban saki: ' + (e.message || e) });
    }

    var inv = (D && D.invoiceLabel) ? D.invoiceLabel(order) : (order.invoiceNo || order.id);
    var s = {};
    try { s = D.settings(); } catch (e) {}
    var caption = c.caption
      ? c.caption.replace(/\{name\}/g, customer.name || 'Customer').replace(/\{invoice\}/g, inv)
                   .replace(/\{shop\}/g, s.shopName || '').replace(/\{total\}/g, String(order.total || ''))
      : ((s.shopName || '') + '\nInvoice: ' + inv + '\nShukriya!');

    var media = file || blob;
    return uploadMedia(c, media, fileName)
      .then(function (mediaId) {
        if (c.template) {
          var params = [
            customer.name || 'Customer',
            inv,
            'Rs. ' + (Math.round(+(order.total || 0))),
            'Rs. ' + (Math.round(+(order.due || 0)))
          ];
          return sendTemplate(c, to, mediaId, fileName, params);
        }
        return sendDocument(c, to, mediaId, fileName, caption);
      })
      .then(function (res) {
        /* audit log — kaam ka record (data change nahi) */
        try {
          var log = (order.whatsappLog || []).slice();
          log.push({ status: 'invoice-pdf', sentAt: new Date().toISOString(),
                     by: (D.currentUser && (D.currentUser() || {}).username) || 'system', channel: 'cloud-api' });
          D.update('orders', order.id, { whatsappLog: log });
        } catch (e) {}
        if (typeof logAction === 'function') {
          logAction('whatsapp.cloud', 'Invoice ' + inv + ' → ' + to + (c.template ? ' (template)' : ' (document)'));
        }
        return { ok: true, to: to, messageId: res.messageId, mode: c.template ? 'template' : 'document' };
      })
      .catch(function (e) {
        var err = (e && e.message && e.code) ? e : { ok: false, message: (e && e.message) || String(e), code: '', hint: '', stage: '' };
        /* token kabhi error message me na jaye */
        if (err.message) err.message = String(err.message).replace(new RegExp(c.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '***');
        return err;
      });
  }

  /* Settings me "Test" — apne number par ek chhoti PDF bhej kar check */
  function testSend(toPhone) {
    var c = cfg();
    if (!c.phoneId || !c.token) return Promise.resolve({ ok: false, message: 'Pehle Phone Number ID aur Token daalein' });
    var to = toWaNumber(toPhone);
    if (!to) return Promise.resolve({ ok: false, message: 'Test number likhein (misal: 03001234567)' });
    var blob;
    try {
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: [80, 120] });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
      doc.text('WhatsApp Direct Test', 40, 20, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.text('Yeh Modern Dry Cleaners app ka test PDF hai.', 40, 30, { align: 'center' });
      doc.text(new Date().toLocaleString(), 40, 38, { align: 'center' });
      blob = doc.output('blob');
    } catch (e) { return Promise.resolve({ ok: false, message: 'Test PDF nahi ban saki: ' + (e.message || e) }); }

    return uploadMedia(c, blob, 'test.pdf').then(function (id) {
      if (c.template) return sendTemplate(c, to, id, 'test.pdf', ['Test', 'TEST-1', 'Rs. 0', 'Rs. 0']);
      return sendDocument(c, to, id, 'test.pdf', 'Modern Dry Cleaners — test message. PDF attach hai.');
    }).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'Test fail', hint: (e && e.hint) || '' };
    });
  }

  function status() {
    var c = cfg();
    if (!c.enabled) return { state: 'off', text: 'Direct sending band' };
    if (!c.phoneId || !c.token) return { state: 'config', text: 'Config adhoori hai' };
    return { state: 'on', text: 'Direct ON' + (c.template ? ' • template: ' + c.template : ' • document (24h window)') };
  }

  window.WA_CLOUD = { cfg, ready, status, toWaNumber, sendInvoiceDirect, testSend, humanError };
})();

/* ============================================================
   SETUP MANAGER (Settings → WhatsApp Direct Send)
   ------------------------------------------------------------
   1. ON/OFF toggle
   2. Phone Number ID + Access Token + Template name + language + caption
   3. "Test bhejein" — asli number par test PDF
   4. 5-step guide (Meta me kya karna hai) - Roman Urdu
   ============================================================ */
window.openWhatsAppCloudManager = function () {
  var c = window.WA_CLOUD.cfg();
  var html = '' +
    '<h3>📤 WhatsApp Direct Send (Invoice PDF)</h3>' +
    '<p class="sub" style="margin-bottom:14px;">PDF khud customer ke WhatsApp par — download aur 📎 attach ki zaroorat nahi.</p>' +

    '<div style="background:#f0fdf4;border:2px solid #25D366;border-radius:10px;padding:12px;margin-bottom:14px;">' +
      '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;">' +
        '<input type="checkbox" id="wacEnabled" ' + (c.enabled ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:#25D366;"/>' +
        '<span style="font-size:13px;"><b>Direct sending ON</b><br>' +
        '<span style="color:#166534;font-size:12px;">ON = invoice PDF seedha WhatsApp par. OFF = purana tareeqa (download + WhatsApp).</span></span>' +
      '</label>' +
    '</div>' +

    '<div class="form-row cols-1" style="gap:10px;">' +
      '<div class="field"><label>Phone Number ID</label>' +
        '<input id="wacPhoneId" placeholder="123456789012345" value="' + escapeHtml(c.phoneId) + '"/>' +
        '<small style="color:var(--text-soft);">Meta → WhatsApp → API Setup se copy karein (phone number NAHI, ID).</small></div>' +
      '<div class="field"><label>Access Token (permanent)</label>' +
        '<input id="wacToken" type="password" placeholder="EAAG..." value="' + escapeHtml(c.token) + '"/>' +
        '<small style="color:var(--text-soft);">System User ka permanent token. Yeh sirf isi device par save hota hai.</small></div>' +
      '<div class="field"><label>Template name <span style="color:var(--text-soft);font-weight:400;">(24 ghante se bahar bhejne ke liye)</span></label>' +
        '<input id="wacTemplate" placeholder="invoice_pdf" value="' + escapeHtml(c.template) + '"/>' +
        '<small style="color:var(--text-soft);">Khali chhorein agar sirf un customers ko bhejna hai jo abhi message kar chuke hain.</small></div>' +
      '<div class="field"><label>Template language</label>' +
        '<input id="wacLang" placeholder="en" value="' + escapeHtml(c.lang) + '"/></div>' +
      '<div class="field"><label>PDF ke sath message (caption)</label>' +
        '<textarea id="wacCaption" rows="3" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:12px;">' +
        escapeHtml(c.caption || '{shop}\nInvoice: {invoice}\nShukriya!') + '</textarea>' +
        '<small style="color:var(--text-soft);">{shop} {invoice} {name} {total} apne aap bhar jate hain.</small></div>' +
    '</div>' +

    '<div style="background:var(--surface-alt);border-radius:10px;padding:12px;margin:14px 0;font-size:12px;line-height:1.6;">' +
      '<b>Test bhejein</b> — asli number par ek test PDF jayegi (pehle save karein).<br>' +
      '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">' +
        '<input id="wacTestPhone" placeholder="03001234567" style="flex:1;min-width:150px;padding:9px;border:1px solid var(--border);border-radius:8px;"/>' +
        '<button class="btn btn-secondary" id="wacTestBtn">Send test</button>' +
      '</div>' +
      '<div id="wacTestOut" style="margin-top:8px;font-weight:700;"></div>' +
    '</div>' +

    '<details style="margin-bottom:14px;background:var(--surface-alt);border-radius:10px;padding:12px;font-size:12px;line-height:1.7;">' +
      '<summary style="cursor:pointer;font-weight:700;">📋 Meta me setup kaise karein (5 step, ek dafa)</summary>' +
      '<ol style="margin:10px 0 0 18px;padding:0;">' +
        '<li><b>Meta Business account</b> banayein (business.meta.facebook.com) aur shop ke naam se verify karwayein.</li>' +
        '<li><b>WhatsApp Business</b> add karein — naya number ya jo number abhi WhatsApp par hai (us number ka WhatsApp app band ho jayega).</li>' +
        '<li><b>API Setup</b> se <b>Phone Number ID</b> aur <b>permanent token</b> (System User) lein — yahin daal dein.</li>' +
        '<li><b>Message Template</b> banayein: category <b>Utility</b>, header <b>DOCUMENT</b>, body me 4 variables (name, invoice, total, due). Approve hone me 1–2 din.</li>' +
        '<li><b>Billing</b> — Meta Billing Hub me card add karein. Pakistan: ~$0.0150 / message (≈ Rs 4.2) — sirf bhejne par.</li>' +
      '</ol>' +
      '<p style="margin-top:10px;color:var(--text-soft);">Note: browser se Meta ko direct request kabhi CORS ki wajah se block ho sakti hai. Us surat me PDF download wala purana raasta khud chal jata hai — app kabhi rukta nahi.</p>' +
    '</details>' +

    '<div class="modal-footer" style="flex-wrap:wrap;gap:8px;">' +
      '<button class="btn btn-ghost" onclick="closeModal()">Cancel</button>' +
      '<button class="btn btn-primary" id="wacSave">💾 Save</button>' +
    '</div>';

  openModal(html, { large: true, onOpen: function (m) {
    var g = function (id) { return m.querySelector('#' + id); };
    g('wacSave').onclick = function () {
      var st = {
        enabled: !!g('wacEnabled').checked,
        phoneId: (g('wacPhoneId').value || '').trim(),
        token: (g('wacToken').value || '').trim(),
        template: (g('wacTemplate').value || '').trim(),
        lang: (g('wacLang').value || 'en').trim() || 'en',
        caption: (g('wacCaption').value || '').trim()
      };
      if (st.enabled && (!st.phoneId || !st.token)) {
        toast('ON karne ke liye Phone Number ID aur Access Token lazmi hain', 'error', 8000);
        return;
      }
      DB.saveSettings({ waCloud: st });
      if (typeof logAction === 'function') logAction('settings.waCloud', 'enabled=' + st.enabled + ' template=' + (st.template || '-'));
      toast('WhatsApp Direct settings save ho gayi', 'success');
      if (window.WA_CLOUD_REFRESH) window.WA_CLOUD_REFRESH();
      closeModal();
    };
    g('wacTestBtn').onclick = function () {
      var out = g('wacTestOut');
      var btn = g('wacTestBtn');
      var phone = (g('wacTestPhone').value || '').trim();
      /* test current fields ke sath — pehle save kar lein */
      var st = {
        enabled: true,
        phoneId: (g('wacPhoneId').value || '').trim(),
        token: (g('wacToken').value || '').trim(),
        template: (g('wacTemplate').value || '').trim(),
        lang: (g('wacLang').value || 'en').trim() || 'en',
        caption: (g('wacCaption').value || '').trim()
      };
      if (!st.phoneId || !st.token) { out.style.color = '#b91c1c'; out.textContent = '❌ Phone Number ID aur Token daalein'; return; }
      if (!phone) { out.style.color = '#b91c1c'; out.textContent = '❌ Test number likhein'; return; }
      DB.saveSettings({ waCloud: st });      /* test ke liye save zaroori */
      btn.disabled = true; btn.textContent = '⏳ Bhej rahe hain…';
      out.style.color = 'var(--text-soft)'; out.textContent = 'PDF upload ho rahi hai…';
      window.WA_CLOUD.testSend(phone).then(function (r) {
        btn.disabled = false; btn.textContent = 'Send test';
        if (r && r.ok) { out.style.color = '#16a34a'; out.textContent = '✅ Test PDF bhej di gayi — WhatsApp check karein'; }
        else {
          out.style.color = '#b91c1c';
          out.innerHTML = '❌ ' + escapeHtml((r && r.message) || 'Test fail') +
            ((r && r.hint) ? '<div style="font-weight:400;margin-top:4px;">👉 ' + escapeHtml(r.hint) + '</div>' : '');
        }
      });
    };
  }});
};

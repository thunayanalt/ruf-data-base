/* ============================================================
   RUF Workspace — printable documents (invoice + payment statement)
   Used by the team app and by the client page, so both print the same sheet.
   ============================================================ */
window.RUFDocs = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => (Number(n) || 0).toLocaleString('en-KW', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const kwd = n => num(n) + ' KWD';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = s => { if (!s) return '—'; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '—' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
  const COMPANY = { name: 'RUF PROJECTS', web: 'www.ruf-partners.com', phone: '+965 65994646', address: 'Shuwaikh Block C, Street 52, Kuwait' };
  const STATUS = { unpaid: ['Unpaid', 'غير مدفوع'], partial: ['Partially paid', 'مدفوع جزئياً'], paid: ['Fully paid', 'مدفوع بالكامل'] };
  const abs = f => { try { return new URL(f, location.href).href; } catch (e) { return f; } };
  // The logo is read once and embedded in the sheet, so it always prints (a new tab may not load it in time otherwise).
  let logo = abs('logo-mark.png');
  try {
    const im = new Image();
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); logo = c.toDataURL('image/png'); } catch (e) { /* keep the link */ } };
    im.src = logo;
  } catch (e) { /* keep the link */ }

  // English label with the Arabic one beside it
  const L = (en, ar) => esc(en) + ' <span class="ar">' + ar + '</span>';

  const CSS = '*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    'body{font-family:Helvetica,Arial,"Segoe UI",Tahoma,sans-serif;color:#1D1918;margin:0;background:#fff;font-size:13px;line-height:1.45}' +
    '.sheet{max-width:820px;margin:0 auto;padding:36px 40px 28px}' +
    '.ar{font-family:Tahoma,"Segoe UI","Geeza Pro",Arial,sans-serif;direction:rtl;unicode-bidi:isolate;color:#8B8680;font-weight:400;margin-left:6px}' +
    '.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:18px;border-bottom:2px solid #1D1918}' +
    '.brand{display:flex;align-items:center;gap:12px}.brand img{height:52px;width:auto}.brand-name{font-size:17px;font-weight:700;letter-spacing:.14em}' +
    '.brand-sub{font-size:11px;color:#8B8680;margin-top:3px;line-height:1.5}' +
    '.doc{text-align:right}.doc-title{font-size:22px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.doc-title .ar{font-size:17px;color:#1D1918;display:block;margin:2px 0 0}' +
    '.meta{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:20px 0 6px}' +
    '.box{border:1px solid #E4E0D8;border-radius:8px;padding:12px 14px}.box h4{margin:0 0 6px;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#8B8680;font-weight:600}' +
    '.box .big{font-size:15px;font-weight:700}.kv{display:flex;justify-content:space-between;gap:10px;padding:2px 0}.kv span:first-child{color:#8B8680}.kv span:last-child{font-weight:600;text-align:right}' +
    'table{width:100%;border-collapse:collapse;margin-top:16px}th{background:#1D1918;color:#fff;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:600;padding:9px 10px;text-align:left}' +
    'th .ar{color:#CFCAC2;text-transform:none;letter-spacing:0}td{padding:9px 10px;border-bottom:1px solid #E4E0D8;vertical-align:top}.r{text-align:right}th.r{text-align:right}' +
    '.sum{margin:16px 0 0 auto;width:380px;max-width:100%;border:1px solid #E4E0D8;border-radius:8px;overflow:hidden}' +
    '.sum .kv{padding:8px 14px;border-bottom:1px solid #E4E0D8}.sum .kv:last-child{border-bottom:none}.sum .kv.main{background:#1D1918;color:#fff;font-size:15px}.sum .kv.main span:first-child,.sum .kv.main .ar{color:#E4E0D8}' +
    '.pill{display:inline-block;padding:4px 12px;border-radius:14px;font-size:12px;font-weight:700}.pill.unpaid{background:#F6E3E1;color:#8E3F38}.pill.partial{background:#FBF0DC;color:#A47C2C}.pill.paid{background:#E6F0E8;color:#3F6B48}' +
    '.bar{height:8px;border-radius:5px;background:#EFEDE7;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;background:#4C6B4F}' +
    '.note{margin-top:16px;color:#5C5751}.foot{margin-top:30px;padding-top:12px;border-top:1px solid #E4E0D8;color:#8B8680;font-size:11px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}' +
    '.empty-row td{color:#8B8680;text-align:center}' +
    '.actions{max-width:820px;margin:14px auto 0;padding:0 40px;display:flex;gap:8px;justify-content:flex-end}.actions button{font:inherit;font-weight:600;padding:9px 16px;border-radius:8px;border:1px solid #1D1918;background:#1D1918;color:#fff;cursor:pointer}.actions button.sec{background:#fff;color:#1D1918}' +
    '@media print{.actions{display:none}.sheet{padding:0}@page{size:A4;margin:14mm}}' +
    '@media (max-width:600px){.sheet{padding:20px 16px}.actions{padding:0 16px}.top{flex-direction:column}.doc{text-align:left}.meta{grid-template-columns:1fr}.sum{width:100%}th,td{padding:8px 6px;font-size:12px}}';

  function head(d, en, ar, lines) {
    return '<div class="top"><div class="brand"><img src="' + esc(logo) + '" alt=""/><div><div class="brand-name">' + COMPANY.name + '</div>' +
      '<div class="brand-sub">' + COMPANY.address + '<br>' + COMPANY.phone + ' · ' + COMPANY.web + '</div></div></div>' +
      '<div class="doc"><div class="doc-title">' + esc(en) + '<span class="ar">' + ar + '</span></div></div></div>' +
      '<div class="meta"><div class="box"><h4>' + L('Client', 'العميل') + '</h4><div class="big">' + esc(d.client) + '</div>' +
      (d.address ? '<div>' + esc(d.address) + '</div>' : '') + (d.phone ? '<div>' + esc(d.phone) + '</div>' : '') +
      (d.project ? '<div style="margin-top:6px;color:#5C5751">' + L('Project', 'المشروع') + ': ' + esc(d.project) + '</div>' : '') + '</div>' +
      '<div class="box">' + lines.map(l => '<div class="kv"><span>' + l[0] + '</span><span>' + l[1] + '</span></div>').join('') + '</div></div>';
  }
  const foot = () => '<div class="foot"><span>' + L('Thank you for your trust', 'شكراً لثقتكم') + '</span><span>' + COMPANY.name + ' · ' + COMPANY.phone + ' · ' + COMPANY.web + '</span></div>';
  const page = (title, body) => '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>' + esc(title) + '</title><style>' + CSS + '</style></head><body>' +
    '<div class="actions"><button class="sec" onclick="window.close()">Close</button><button onclick="window.print()">Print / Save as PDF</button></div><div class="sheet">' + body + '</div></body></html>';
  const statusPill = pay => '<span class="pill ' + esc(pay.status) + '">' + STATUS[pay.status][0] + ' <span class="ar" style="color:inherit">' + STATUS[pay.status][1] + '</span></span>';

  function invoice(d) {
    const t = d.totals, pay = d.pay, inv = d.invoice;
    let b = head(d, 'Invoice', 'فاتورة', [[L('Invoice No.', 'رقم الفاتورة'), esc(inv.number)], [L('Date', 'التاريخ'), fmt(inv.date)]].concat(d.quoteNumber ? [[L('Quotation ref.', 'رقم عرض السعر'), esc(d.quoteNumber)]] : []).concat([[L('Status', 'حالة الدفع'), statusPill(pay)]]));
    b += '<table><tr><th>' + L('Description', 'الوصف') + '</th><th class="r">' + L('Qty', 'الكمية') + '</th><th>' + L('Unit', 'الوحدة') + '</th><th class="r">' + L('Unit price', 'سعر الوحدة') + '</th><th class="r">' + L('Total', 'الإجمالي') + '</th></tr>' +
      d.items.map(it => '<tr><td>' + esc(it.desc) + '</td><td class="r">' + esc(it.qty) + '</td><td>' + esc(it.unit) + '</td><td class="r">' + num(it.price) + '</td><td class="r">' + num((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)) + '</td></tr>').join('') + '</table>';
    b += '<div class="sum">' + (t.disc ? '<div class="kv"><span>' + L('Subtotal', 'المجموع الفرعي') + '</span><span>' + kwd(t.sub) + '</span></div><div class="kv"><span>' + L('Discount', 'الخصم') + '</span><span>− ' + kwd(t.disc) + '</span></div>' : '') +
      '<div class="kv"><span>' + L('Total', 'الإجمالي') + '</span><span>' + kwd(t.total) + '</span></div>' +
      '<div class="kv"><span>' + L('Paid', 'المدفوع') + '</span><span>' + kwd(pay.paid) + '</span></div>' +
      '<div class="kv main"><span>' + L('Amount due', 'المبلغ المستحق') + '</span><span>' + kwd(pay.remaining) + '</span></div></div>';
    if (inv.note) b += '<div class="note">' + esc(inv.note) + '</div>';
    return page('Invoice ' + inv.number, b + foot());
  }

  function statement(d) {
    const pay = d.pay, inv = d.invoice;
    let b = head(d, 'Payment statement', 'كشف الدفعات', [[L('Date', 'التاريخ'), fmt(d.today)], [L('Invoice No.', 'رقم الفاتورة'), esc(inv.number)]].concat(d.quoteNumber ? [[L('Quotation ref.', 'رقم عرض السعر'), esc(d.quoteNumber)]] : []).concat([[L('Status', 'حالة الدفع'), statusPill(pay)]]));
    b += '<table><tr><th>#</th><th>' + L('Date', 'التاريخ') + '</th><th>' + L('Payment', 'الدفعة') + '</th><th>' + L('Method', 'طريقة الدفع') + '</th><th class="r">' + L('Amount', 'المبلغ') + '</th></tr>' +
      (d.payments.length ? d.payments.map((p, i) => '<tr><td>' + (i + 1) + '</td><td>' + fmt(p.date) + '</td><td>' + esc(p.note || (i === 0 ? 'Deposit' : 'Payment ' + (i + 1))) + '</td><td>' + esc(p.method || '') + '</td><td class="r">' + num(p.amount) + '</td></tr>').join('')
        : '<tr class="empty-row"><td colspan="5">' + L('No payments received yet', 'لا توجد دفعات مستلمة') + '</td></tr>') + '</table>';
    b += '<div class="sum"><div class="kv"><span>' + L('Contract total', 'إجمالي العقد') + '</span><span>' + kwd(pay.total) + '</span></div>' +
      '<div class="kv"><span>' + L('Total paid', 'إجمالي المدفوع') + '</span><span>' + kwd(pay.paid) + '</span></div>' +
      '<div class="kv"><span>' + L('Paid %', 'نسبة السداد') + '</span><span>' + (Math.round(pay.pct * 10) / 10) + '%</span></div>' +
      '<div class="kv main"><span>' + L('Remaining', 'المبلغ المتبقي') + '</span><span>' + kwd(pay.remaining) + '</span></div></div>' +
      '<div class="sum" style="border:none;border-radius:0"><div class="bar"><i style="width:' + Math.round(pay.pct) + '%"></i></div></div>';
    return page('Payment statement ' + inv.number, b + foot());
  }

  function quotation(d) {
    const t = d.totals, q = d.quote, bal = (Number(t.total) || 0) - (Number(t.deposit) || 0);
    let b = head(d, 'Quotation', 'عرض سعر', [[L('Quotation No.', 'رقم عرض السعر'), esc(q.number) + (q.version > 1 ? ' · v' + esc(q.version) : '')], [L('Date', 'التاريخ'), fmt(q.date)], [L('Valid until', 'صالح حتى'), fmt(q.validUntil)]]);
    if (q.note) b += '<div class="note" style="margin-top:10px">' + esc(q.note) + '</div>';
    b += '<table><tr><th>' + L('Description', 'الوصف') + '</th><th class="r">' + L('Qty', 'الكمية') + '</th><th>' + L('Unit', 'الوحدة') + '</th><th class="r">' + L('Unit price', 'سعر الوحدة') + '</th><th class="r">' + L('Total', 'الإجمالي') + '</th></tr>' +
      d.items.map(it => '<tr><td>' + esc(it.desc) + '</td><td class="r">' + esc(it.qty) + '</td><td>' + esc(it.unit) + '</td><td class="r">' + num(it.price) + '</td><td class="r">' + num((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)) + '</td></tr>').join('') + '</table>';
    b += '<div class="sum">' + (t.disc ? '<div class="kv"><span>' + L('Subtotal', 'المجموع الفرعي') + '</span><span>' + kwd(t.sub) + '</span></div><div class="kv"><span>' + L('Discount', 'الخصم') + '</span><span>− ' + kwd(t.disc) + '</span></div>' : '') +
      '<div class="kv main"><span>' + L('Total', 'الإجمالي') + '</span><span>' + kwd(t.total) + '</span></div></div>';
    const terms = [[L('Deposit ' + (q.depositPct || 0) + '% on approval', 'دفعة مقدمة'), kwd(t.deposit)], [L('Balance' + (q.balanceTerms ? ' ' + String(q.balanceTerms).toLowerCase() : ''), 'المبلغ المتبقي'), kwd(bal)]].concat(q.duration ? [[L('Estimated duration', 'المدة'), esc(q.duration)]] : []);
    b += '<div class="meta" style="margin-top:18px"><div class="box"><h4>' + L('Payment terms', 'شروط الدفع') + '</h4>' + terms.map(l => '<div class="kv"><span>' + l[0] + '</span><span style="white-space:nowrap">' + l[1] + '</span></div>').join('') + '</div>' +
      '<div class="box">' + (q.included ? '<h4>' + L('Included', 'يشمل') + '</h4><div>' + esc(q.included) + '</div>' : '') + (q.excluded ? '<h4 style="margin-top:' + (q.included ? '10px' : '0') + '">' + L('Not included', 'لا يشمل') + '</h4><div>' + esc(q.excluded) + '</div>' : '') + (!q.included && !q.excluded ? '<h4>' + L('Notes', 'ملاحظات') + '</h4><div style="color:#8B8680">—</div>' : '') + '</div></div>';
    return page('Quotation ' + q.number, b + foot());
  }

  // Opens the sheet in a new tab; the person prints or saves it as a PDF from there.
  function open(html) {
    const w = window.open('', '_blank');
    if (!w) return false;
    w.document.open(); w.document.write(html); w.document.close();
    return true;
  }
  return { invoice, statement, quotation, open, STATUS, kwd, fmt };
})();

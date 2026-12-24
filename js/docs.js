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

  // One language shows at a time (English or Arabic), chosen with the buttons on the sheet.
  const L = (en, ar) => '<span class="en">' + esc(en) + '</span><span class="ar">' + ar + '</span>';
  const CONTACT = '<span class="num">@rufprojects</span>  |  <span class="num">' + COMPANY.phone + '</span>  |  <span class="num">info@ruf-partners.com</span>  |  ';

  // Formal, squared-off sheet: logo and title on top, black section bars, ruled tables, signature line.
  const CSS = '*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    'body{font-family:Helvetica,Arial,"Segoe UI",Tahoma,sans-serif;color:#1D1918;margin:0;background:#fff;font-size:12.5px;line-height:1.45}' +
    '.ar{display:none}html[lang=ar] .ar{display:inline}html[lang=ar] .en{display:none}html[lang=ar] body{font-family:Tahoma,"Segoe UI","Geeza Pro",Arial,sans-serif}' +
    '.num,td,.v{unicode-bidi:plaintext}' +
    '.sheet{max-width:820px;margin:0 auto;padding:34px 40px 26px}' +
    '.top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:14px;border-bottom:2.5px solid #1D1918}' +
    '.top img{height:88px;width:auto;display:block}' +
    '.doc{min-width:270px}.doc-title{font-size:21px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;text-align:right;margin-bottom:10px}' +
    'html[lang=ar] .doc-title{letter-spacing:0;text-align:left;font-size:23px}' +
    'table{width:100%;border-collapse:separate;border-spacing:0;border:1px solid #D9D5CC;border-radius:9px;overflow:hidden}td,th{border:0;border-bottom:1px solid #D9D5CC;border-inline-end:1px solid #D9D5CC;padding:6px 9px;vertical-align:middle;text-align:left}td:last-child,th:last-child{border-inline-end:0}tr:last-child td{border-bottom:0}html[lang=ar] td,html[lang=ar] th{text-align:right}' +
    '.k{color:#6F6A63;width:42%;background:#FAF9F6}.v{font-weight:600}' +
    '.bar{background:#1D1918;color:#fff;font-weight:700;font-size:11px;letter-spacing:.06em;text-transform:uppercase;padding:7px 10px;border-color:#1D1918}html[lang=ar] .bar{letter-spacing:0;font-size:12px}' +
    '.two{display:grid;grid-template-columns:1.15fr 1fr;gap:18px;margin-top:16px;align-items:start}' +
    '.items{margin-top:16px}.items th{background:#1D1918;color:#fff;border-color:#1D1918;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:700;padding:8px 9px}html[lang=ar] .items th{letter-spacing:0;font-size:11.5px}' +
    '.items td{padding:8px 9px}.items tr:nth-child(odd) td{background:#FAF9F6}' +
    '.r,th.r{text-align:right}html[lang=ar] .r,html[lang=ar] th.r{text-align:left}.c,th.c{text-align:center}html[lang=ar] .c,html[lang=ar] th.c{text-align:center}' +
    '.sec td{background:#EFEDE7 !important;font-weight:700;font-size:11px;letter-spacing:.04em;text-transform:uppercase}html[lang=ar] .sec td{letter-spacing:0}' +
    '.sub td{background:#1D1918 !important;color:#fff;border-color:#1D1918;font-weight:700}' +
    '.empty td{color:#8B8680;text-align:center !important}' +
    '.end{display:grid;grid-template-columns:1.15fr 1fr;gap:18px;margin-top:16px;align-items:start}' +
    '.notes h4{margin:0 0 4px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#1D1918}html[lang=ar] .notes h4{letter-spacing:0;font-size:12px}.notes ul{margin:0;padding:0 16px;color:#4F4A44}.notes li{margin:2px 0}.notes p{margin:0 0 8px;color:#4F4A44}' +
    '.tot td{padding:7px 10px}.tot .k{width:55%}.tot .v{text-align:right}html[lang=ar] .tot .v{text-align:left}' +
    '.tot .main td{background:#1D1918;color:#fff;border-color:#1D1918;font-weight:700;font-size:14px;padding:10px}' +
    '.pill{font-weight:700}.pill.unpaid{color:#8E3F38}.pill.partial{color:#8A6417}.pill.paid{color:#3F6B48}' +
    '.sign{display:grid;grid-template-columns:1.3fr 1.3fr 1fr;gap:18px;margin-top:34px}.sign div{border:1px solid #D9D5CC;border-radius:9px;height:46px;padding:5px 8px;color:#8B8680;font-size:10.5px}' +
    '.foot{margin-top:22px;padding-top:10px;border-top:1px solid #1D1918;color:#6F6A63;font-size:11px;text-align:center;white-space:pre-wrap}' +
    '.actions{max-width:820px;margin:14px auto 0;padding:0 40px;display:flex;gap:8px;justify-content:flex-end}.actions button{font:inherit;font-weight:600;padding:9px 16px;border-radius:8px;border:1px solid #1D1918;background:#1D1918;color:#fff;cursor:pointer}.actions button.sec{background:#fff;color:#1D1918}' +
    '.actions .lang{margin-inline-end:auto;display:flex;gap:6px}.actions .lang button{background:#fff;color:#8B8680;border-color:#E4E0D8;padding:9px 12px}html[lang=en] .actions .lang button[data-l=en],html[lang=ar] .actions .lang button[data-l=ar]{color:#1D1918;border-color:#1D1918}' +
    '@media print{.actions{display:none}.sheet{padding:0}@page{size:A4;margin:14mm}tr,.sign,.end{break-inside:avoid}}' +
    '@media (max-width:600px){.sheet{padding:20px 14px}.actions{padding:0 14px;flex-wrap:wrap}.top{flex-direction:column;align-items:stretch}.top img{height:56px}.doc-title{text-align:left}.two,.end{grid-template-columns:1fr}.sign{grid-template-columns:1fr 1fr}td,th{padding:6px 6px;font-size:11.5px}}';

  const kvTable = (title, rows) => '<table><tr><td class="bar" colspan="2">' + title + '</td></tr>' + rows.map(r => '<tr><td class="k">' + r[0] + '</td><td class="v">' + r[1] + '</td></tr>').join('') + '</table>';
  function head(d, en, ar, lines, rightTitle, rightRows) {
    const who = [[L('Client name', 'اسم العميل'), esc(d.client)], [L('Phone', 'الهاتف'), d.phone ? '<span class="num">' + esc(d.phone) + '</span>' : ''], [L('Address', 'العنوان'), esc(d.address || '')], [L('Project', 'المشروع'), esc(d.project || '')]].filter((r, i) => i === 0 || r[1]);
    return '<div class="top"><img src="' + esc(logo) + '" alt="RUF"/><div class="doc"><div class="doc-title">' + L(en, ar) + '</div>' +
      '<table>' + lines.map(l => '<tr><td class="k">' + l[0] + '</td><td class="v">' + l[1] + '</td></tr>').join('') + '</table></div></div>' +
      '<div class="two">' + kvTable(L('Customer', 'العميل'), who) + kvTable(rightTitle, rightRows) + '</div>';
  }
  const sign = () => '<div class="sign"><div>' + L('Signature', 'التوقيع') + '</div><div>' + L('Name', 'الاسم') + '</div><div>' + L('Date', 'التاريخ') + '</div></div>';
  const foot = () => '<div class="foot">' + CONTACT + L('Kuwait', 'الكويت') + '</div>';
  const notes = (items, lead) => '<div class="notes"><h4>' + L('Notes', 'ملاحظات') + '</h4>' + (lead ? '<p>' + esc(lead) + '</p>' : '') + '<ul>' + items.map(x => '<li>' + x + '</li>').join('') + '</ul></div>';
  const page = (title, body) => '<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>' + esc(title) + '</title><style>' + CSS + '</style><script>function setLang(l){document.documentElement.lang=l;document.documentElement.dir=l==="ar"?"rtl":"ltr";try{localStorage.setItem("ruf_doc_lang",l)}catch(e){}}try{setLang(localStorage.getItem("ruf_doc_lang")==="ar"?"ar":"en")}catch(e){}<\/script></head><body>' +
    '<div class="actions"><div class="lang"><button data-l="en" onclick="setLang(\'en\')">English</button><button data-l="ar" onclick="setLang(\'ar\')">عربي</button></div><button class="sec" onclick="window.close()">' + L('Close', 'إغلاق') + '</button><button onclick="window.print()">' + L('Print / Save as PDF', 'طباعة / حفظ PDF') + '</button></div><div class="sheet">' + body + sign() + foot() + '</div></body></html>';
  const statusPill = pay => '<span class="pill ' + esc(pay.status) + '">' + L(STATUS[pay.status][0], STATUS[pay.status][1]) + '</span>';
  const itemsTable = items => '<table class="items"><tr><th>' + L('Description', 'الوصف') + '</th><th class="c">' + L('Qty', 'الكمية') + '</th><th class="c">' + L('Unit', 'الوحدة') + '</th><th class="r">' + L('Price (KWD)', 'السعر (د.ك)') + '</th><th class="r">' + L('Total (KWD)', 'الإجمالي (د.ك)') + '</th></tr>' +
    items.map(it => '<tr><td>' + esc(it.desc) + '</td><td class="c">' + esc(it.qty) + '</td><td class="c">' + esc(it.unit) + '</td><td class="r">' + num(it.price) + '</td><td class="r"><b>' + num((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)) + '</b></td></tr>').join('') + '</table>';
  const totTable = rows => '<table class="tot">' + rows.map(r => '<tr' + (r[2] ? ' class="main"' : '') + '><td class="' + (r[2] ? '' : 'k') + '">' + r[0] + '</td><td class="v">' + r[1] + '</td></tr>').join('') + '</table>';
  const discRows = t => t.disc ? [[L('Subtotal', 'المجموع'), num(t.sub)], [L('Discount', 'الخصم'), '− ' + num(t.disc)]] : [];

  function quotation(d) {
    const t = d.totals, q = d.quote, bal = (Number(t.total) || 0) - (Number(t.deposit) || 0);
    let b = head(d, 'Quotation', 'عرض سعر', [[L('Quote No.', 'رقم العرض'), esc(q.number) + (q.version > 1 ? ' · v' + esc(q.version) : '')], [L('Date', 'التاريخ'), fmt(q.date)], [L('Valid until', 'صالح حتى'), fmt(q.validUntil)]],
      L('Payment terms', 'شروط الدفع'), [[L('Deposit ' + (q.depositPct || 0) + '% on approval', 'دفعة مقدمة ' + (q.depositPct || 0) + '% عند الموافقة'), num(t.deposit)], [L('Balance' + (q.balanceTerms ? ' ' + String(q.balanceTerms).toLowerCase() : ''), 'المبلغ المتبقي'), num(bal)]].concat(q.duration ? [[L('Estimated duration', 'المدة المتوقعة'), esc(q.duration)]] : []));
    b += itemsTable(d.items);
    const ns = [L('Prices in Kuwaiti Dinar (KWD).', 'الأسعار بالدينار الكويتي.'), L('This quotation is valid until ' + fmt(q.validUntil) + '.', 'عرض السعر ساري حتى ' + fmt(q.validUntil) + '.')]
      .concat(q.included ? ['<b>' + L('Included', 'يشمل') + ':</b> ' + esc(q.included)] : []).concat(q.excluded ? ['<b>' + L('Not included', 'لا يشمل') + ':</b> ' + esc(q.excluded)] : []);
    b += '<div class="end">' + notes(ns, q.note) + totTable(discRows(t).concat([[L('Total (KWD)', 'الإجمالي (د.ك)'), num(t.total), 1]])) + '</div>';
    return page('Quotation ' + q.number, b);
  }

  function invoice(d) {
    const t = d.totals, pay = d.pay, inv = d.invoice;
    let b = head(d, 'Invoice', 'فاتورة', [[L('Invoice No.', 'رقم الفاتورة'), esc(inv.number)], [L('Date', 'التاريخ'), fmt(inv.date)]].concat(d.quoteNumber ? [[L('Ref. Quote No.', 'رقم عرض السعر'), esc(d.quoteNumber)]] : []),
      L('Payment status', 'حالة الدفع'), [[L('Status', 'الحالة'), statusPill(pay)], [L('Paid', 'المدفوع'), num(pay.paid)], [L('Paid %', 'النسبة'), (Math.round(pay.pct * 10) / 10) + '%'], [L('Remaining', 'المتبقي'), num(pay.remaining)]]);
    b += itemsTable(d.items);
    b += '<div class="end">' + notes([L('All amounts in Kuwaiti Dinar (KWD).', 'جميع المبالغ بالدينار الكويتي.'), L('Payment by bank transfer, KNET or cash.', 'الدفع عن طريق التحويل البنكي أو كي نت أو نقداً.')], inv.note) +
      totTable(discRows(t).concat([[L('Total', 'الإجمالي'), num(t.total)], [L('Paid', 'المدفوع'), num(pay.paid)], [L('Amount due (KWD)', 'المبلغ المستحق (د.ك)'), num(pay.remaining), 1]])) + '</div>';
    return page('Invoice ' + inv.number, b);
  }

  function statement(d) {
    const pay = d.pay, inv = d.invoice;
    let b = head(d, 'Payment statement', 'كشف الدفعات', [[L('Statement date', 'التاريخ'), fmt(d.today)], [L('Invoice No.', 'رقم الفاتورة'), esc(inv.number)]].concat(d.quoteNumber ? [[L('Ref. Quote No.', 'رقم عرض السعر'), esc(d.quoteNumber)]] : []),
      L('Payment status', 'حالة الدفع'), [[L('Status', 'الحالة'), statusPill(pay)], [L('Paid %', 'النسبة'), (Math.round(pay.pct * 10) / 10) + '%'], [L('Remaining', 'المتبقي'), num(pay.remaining)]]);
    b += '<table class="items"><tr><th>' + L('Description', 'الوصف') + '</th><th class="c">' + L('Date', 'التاريخ') + '</th><th class="c">' + L('Method', 'طريقة الدفع') + '</th><th class="r">' + L('Amount (KWD)', 'المبلغ (د.ك)') + '</th></tr>' +
      '<tr class="sec"><td colspan="4">' + L('Contract value', 'قيمة العقد') + '</td></tr><tr><td>' + L('Total contract value' + (d.quoteNumber ? ' — as per Quotation ' + d.quoteNumber : ''), 'إجمالي قيمة العقد' + (d.quoteNumber ? ' حسب عرض السعر ' + esc(d.quoteNumber) : '')) + '</td><td class="c">' + fmt(inv.date) + '</td><td class="c">—</td><td class="r"><b>' + num(pay.total) + '</b></td></tr>' +
      '<tr class="sec"><td colspan="4">' + L('Payments received', 'الدفعات المستلمة') + '</td></tr>' +
      (d.payments.length ? d.payments.map((p, i) => '<tr><td>' + (p.note ? esc(p.note) : i === 0 ? L('1st payment — Deposit', 'الدفعة الأولى — عربون') : L('Payment ' + (i + 1), 'الدفعة ' + (i + 1))) + '</td><td class="c">' + fmt(p.date) + '</td><td class="c">' + esc(p.method || '—') + '</td><td class="r"><b>' + num(p.amount) + '</b></td></tr>').join('')
        : '<tr class="empty"><td colspan="4">' + L('No payments received yet', 'لا توجد دفعات مستلمة') + '</td></tr>') +
      '<tr class="sub"><td colspan="3" class="r">' + L('Total paid', 'إجمالي المدفوع') + '</td><td class="r">' + num(pay.paid) + '</td></tr></table>';
    b += '<div class="end">' + notes([L('All amounts in Kuwaiti Dinar (KWD).', 'جميع المبالغ بالدينار الكويتي.')].concat(d.quoteNumber ? [L('This statement is based on Quotation ' + d.quoteNumber + '.', 'هذا الكشف مبني على عرض السعر ' + esc(d.quoteNumber) + '.')] : []).concat([L('Payment by bank transfer, KNET or cash.', 'الدفع عن طريق التحويل البنكي أو كي نت أو نقداً.')])) +
      totTable([[L('Contract total', 'إجمالي العقد'), num(pay.total)], [L('Total paid', 'المدفوع'), num(pay.paid)], [L('Paid %', 'النسبة'), (Math.round(pay.pct * 10) / 10) + '%'], [L('Remaining (KWD)', 'المتبقي (د.ك)'), num(pay.remaining), 1]]) + '</div>';
    return page('Payment statement ' + inv.number, b);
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

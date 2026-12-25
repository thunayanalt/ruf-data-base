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

  // Three views, chosen with the buttons on the sheet: English, Arabic, or Arabic with English beside it.
  // Invoices and payment requests always carry Arabic (Kuwait requires Arabic on invoices; a second language may sit beside it).
  const L = (en, ar) => '<span class="ar">' + ar + '</span><span class="en">' + esc(en) + '</span>';
  const LICENCE = String(((window.RUF_CONFIG || {}).commercialLicence) || '').trim();
  const TERMS = dep => [
    ['A deposit of ' + dep + '% confirms the order. It is not refundable once production has started.', 'دفعة مقدمة بنسبة ' + dep + '% لتأكيد الطلب، وهي غير مستردة بعد بدء التصنيع.'],
    ['Production starts after the client approves the final drawings. Changes after approval are priced separately.', 'يبدأ التصنيع بعد اعتماد العميل للمخططات النهائية، وأي تعديل بعد الاعتماد يُسعّر بشكل منفصل.'],
    ['The duration is counted from the date of the deposit and the drawing approval.', 'تُحتسب المدة من تاريخ استلام الدفعة المقدمة واعتماد المخططات.'],
    ['The client provides access, power and a ready site on the agreed date. Delays caused by the site move the delivery date.', 'يلتزم العميل بتجهيز الموقع وتوفير الكهرباء وإمكانية الدخول في الموعد المتفق عليه، وأي تأخير من الموقع يؤجل موعد التسليم.'],
    ['Natural wood, veneer and stone vary slightly in colour and grain.', 'الأخشاب الطبيعية والقشرة والرخام تختلف قليلاً في اللون والتعريق.'],
    ['The warranty does not cover water damage, misuse or changes made by others.', 'لا يشمل الضمان أضرار المياه أو سوء الاستخدام أو التعديلات من أطراف أخرى.'],
    ['All items remain the property of RUF Projects until paid in full.', 'تبقى جميع البنود ملكاً لشركة رف حتى سداد كامل المبلغ.']];
  const DUR = { '3 months': '3 أشهر', '6 months': '6 أشهر', '1 year': 'سنة واحدة', '2 years': 'سنتان', '3 years': '3 سنوات', '5 years': '5 سنوات', '10 years': '10 سنوات' };
  const durAr = v => DUR[v] || esc(v);
  // Warranty is chosen on every quotation; electrical items carry their own. These lines are always printed after the terms.
  const warrantyLines = q => {
    const w = String(q.warranty || '').trim(), e = String(q.warrantyElec || '').trim(), out = [];
    if (w) out.push(L('Warranty: ' + w + ' on workmanship and materials, from the handover date.', 'الضمان: ' + durAr(w) + ' على المصنعية والمواد من تاريخ التسليم.'));
    if (e && e !== 'none') out.push(L('Electrical items (lights, drivers, switches, motors) have a separate warranty of ' + e + ' from the handover date.', 'الأجهزة الكهربائية (الإضاءة، المحولات، المفاتيح، المحركات) لها ضمان منفصل لمدة ' + durAr(e) + ' من تاريخ التسليم.'));
    return out;
  };
  const defaultTerms = dep => TERMS(dep || 50).map(x => x[0]);
  const CONTACT = '<span class="num">@rufprojects</span>  |  <span class="num">' + COMPANY.phone + '</span>  |  <span class="num">info@ruf-partners.com</span>  |  ';

  // Close to the original RUF templates: big logo, title with ruled number rows, black section bars,
  // compact ruled tables with square corners — plus a summary box, next steps and a paid-so-far bar for the client.
  const CSS = '*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    'body{font-family:Helvetica,Arial,"Segoe UI",Tahoma,sans-serif;color:#1D1918;margin:0;background:#fff;font-size:11px;line-height:1.35}' +
    '.ar{display:none}html[lang=ar] .ar{display:inline}html[lang=ar] .en{display:none}html[data-mode=bi] .en{display:inline;font-size:.8em;font-weight:400;opacity:.62;margin-inline-start:6px;letter-spacing:0;text-transform:none}html[data-mode=bi] .doc-title .en{font-size:.55em}html[lang=ar] body{font-family:Tahoma,"Segoe UI","Geeza Pro",Arial,sans-serif;font-size:11.5px}' +
    '.num,td,.v{unicode-bidi:plaintext}' +
    '.sheet{max-width:794px;margin:0 auto;padding:30px 36px 22px}' +
    '.top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:10px;border-bottom:3px solid #1D1918}' +
    '.top img{height:76px;width:auto;display:block}' +
    '.doc{width:47%}.doc-title{font-size:19px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;text-align:right;padding-bottom:7px;margin-bottom:6px;border-bottom:1px solid #1D1918}html[lang=ar] .doc-title{letter-spacing:0;text-align:left;font-size:21px}' +
    'table{width:100%;border-collapse:collapse}td,th{border:1px solid #CFCBC3;padding:4px 7px;vertical-align:middle;text-align:left}html[lang=ar] td,html[lang=ar] th{text-align:right}' +
    '.meta td.k{border:0;background:none;text-align:right;color:#6F6A63;width:48%;padding:3px 8px}html[lang=ar] .meta td.k{text-align:left}.meta td.v{padding:3px 8px}' +
    '.k{color:#6F6A63;width:34%;background:#F4F2EE}.v{font-weight:600}' +
    '.bar{background:#1D1918;color:#fff;font-weight:700;font-size:10px;letter-spacing:.05em;text-transform:uppercase;padding:5px 7px;border:1px solid #1D1918}html[lang=ar] .bar{letter-spacing:0;font-size:11px}' +
    '.two{display:grid;grid-template-columns:1.5fr 1fr;gap:34px;margin-top:8px;align-items:start}.two .side .k{width:46%}.two .side .v{text-align:right}html[lang=ar] .two .side .v{text-align:left}' +
    '.items{margin-top:10px}.items th{background:#1D1918;color:#fff;border-color:#1D1918;font-size:9.5px;letter-spacing:.04em;text-transform:uppercase;font-weight:700;padding:6px 7px;text-align:center}html[lang=ar] .items th{letter-spacing:0;font-size:10.5px;text-align:center}' +
    '.items td{padding:7px 7px}.items th:first-child{text-align:left}html[lang=ar] .items th:first-child{text-align:right}' +
    '.r,th.r{text-align:right}html[lang=ar] .r,html[lang=ar] th.r{text-align:left}.c,th.c{text-align:center}html[lang=ar] .c,html[lang=ar] th.c{text-align:center}' +
    '.sec td{background:#F4F2EE;font-weight:700;font-size:10px;letter-spacing:.03em;text-transform:uppercase;padding:5px 7px}html[lang=ar] .sec td{letter-spacing:0}' +
    '.sub td{background:#1D1918;color:#fff;border-color:#1D1918;font-weight:700;font-size:10px;padding:5px 7px}' +
    '.empty td{color:#8B8680;text-align:center !important}' +
    '.end{display:grid;grid-template-columns:1.5fr 1fr;gap:34px;margin-top:12px;align-items:start}' +
    '.notes{font-size:10px;color:#4F4A44}.notes h4{margin:0 0 3px;font-size:10px;font-weight:700;color:#1D1918}.notes ul{margin:0;padding:0 13px}.notes li{margin:1px 0}.notes p{margin:0 0 5px}' +
    '.tot td{padding:5px 8px}.tot .k{width:52%;text-align:center}.tot .v{text-align:right}html[lang=ar] .tot .v{text-align:left}' +
    '.tot .main td{background:#1D1918;color:#fff;border-color:#1D1918;font-weight:700;font-size:12.5px;padding:9px 8px}.tot .main td:first-child{text-align:center}' +
    '.stack{display:grid;gap:10px}' +
    '.pill{font-weight:700}.pill.unpaid{color:#8E3F38}.pill.partial{color:#8A6417}.pill.paid{color:#3F6B48}' +
    '.prog{height:7px;background:#E7E3DB;margin-top:4px}.prog i{display:block;height:100%;background:#1D1918}' +
    '.steps{display:grid;grid-template-columns:repeat(3,1fr);margin-top:14px;border:1px solid #CFCBC3}.steps div{padding:8px 10px;border-inline-end:1px solid #CFCBC3;display:flex;gap:9px;align-items:flex-start}.steps div:last-child{border-inline-end:0}' +
    '.steps b{flex:0 0 20px;height:20px;background:#1D1918;color:#fff;font-size:10.5px;display:flex;align-items:center;justify-content:center}.steps span.t{font-weight:700;display:block}.steps span.d{color:#6F6A63;font-size:10px;display:block;margin-top:1px}' +
    '.terms{margin-top:12px;border:1px solid #CFCBC3}.terms h4{margin:0;background:#F4F2EE;border-bottom:1px solid #CFCBC3;padding:5px 7px;font-size:10px;font-weight:700;letter-spacing:.03em;text-transform:uppercase}html[lang=ar] .terms h4{letter-spacing:0}.terms ol{margin:0;padding:6px 26px 7px;font-size:10px;color:#4F4A44}.terms li{margin:1.5px 0}' +
    '.sign .stamp{height:62px}.lic{margin-top:2px}html[data-mode=bi] .actions .en{display:none}html[data-mode=bi] .items td .en,html[data-mode=bi] .notes li .en,html[data-mode=bi] .terms li .en,html[data-mode=bi] .pill .en{display:block;margin:1px 0 0;text-align:inherit}.items td.c{white-space:nowrap}html[data-mode=bi] .k{white-space:nowrap}html[data-mode=bi] .two .side .k{width:58%}html[data-mode=bi] .meta td.k{width:54%}html[data-mode=bi] .tot .k{width:60%}html[data-mode=bi] .doc{width:52%}' +
    '.sign{display:grid;grid-template-columns:1.4fr 1.5fr 1fr;gap:0 34px;margin-top:26px}.sign div{border:1px solid #CFCBC3;height:34px;padding:3px 6px;color:#8B8680;font-size:9.5px}.sign div:nth-child(2){margin-inline-start:-34px;border-inline-start:0}' +
    '.foot{margin-top:16px;padding-top:7px;border-top:1px solid #CFCBC3;color:#6F6A63;font-size:9.5px;text-align:center;white-space:pre-wrap}' +
    '.actions{max-width:794px;margin:14px auto 0;padding:0 36px;display:flex;gap:8px;justify-content:flex-end;font-size:12.5px}.actions button{font:inherit;font-weight:600;padding:9px 16px;border-radius:8px;border:1px solid #1D1918;background:#1D1918;color:#fff;cursor:pointer}.actions button.sec{background:#fff;color:#1D1918}' +
    '.actions .lang{margin-inline-end:auto;display:flex;gap:6px}.actions .lang button{background:#fff;color:#8B8680;border-color:#E4E0D8;padding:9px 12px}.actions .lang button.on{color:#1D1918;border-color:#1D1918}' +
    '@media print{.actions{display:none}.sheet{padding:0;max-width:none}@page{size:A4;margin:13mm}tr,.sign,.end,.steps{break-inside:avoid}}' +
    '@media (max-width:600px){.sheet{padding:18px 12px}.actions{padding:0 12px;flex-wrap:wrap}.top{flex-direction:column;gap:10px}.top img{height:54px}.doc{width:100%}.doc-title{text-align:left}.two,.end{grid-template-columns:1fr;gap:10px}.steps{grid-template-columns:1fr}.steps div{border-inline-end:0;border-bottom:1px solid #CFCBC3}.steps div:last-child{border-bottom:0}.sign{grid-template-columns:1fr 1fr;gap:8px}.sign div:nth-child(2){margin:0;border:1px solid #CFCBC3}td,th{padding:5px 5px}}';

  const kvTable = (title, rows, cls) => '<table class="' + (cls || '') + '"><tr><td class="bar" colspan="2">' + title + '</td></tr>' + rows.map(r => '<tr><td class="k">' + r[0] + '</td><td class="v">' + r[1] + '</td></tr>').join('') + '</table>';
  function head(d, en, ar, lines, sideTitle, sideRows) {      // logo | title + ruled number rows, then customer | summary
    const who = [[L('Client name', 'اسم العميل'), esc(d.client)], [L('Phone', 'الهاتف'), d.phone ? '<span class="num">' + esc(d.phone) + '</span>' : ''], [L('Address', 'العنوان'), esc(d.address || '')], [L('Project', 'المشروع'), esc(d.project || '')]];
    return '<div class="top"><img src="' + esc(logo) + '" alt="RUF"/><div class="doc"><div class="doc-title">' + L(en, ar) + '</div>' +
      '<table class="meta">' + lines.map(l => '<tr><td class="k">' + l[0] + '</td><td class="v">' + l[1] + '</td></tr>').join('') + '</table></div></div>' +
      '<div class="two">' + kvTable(L('Customer', 'العميل'), who) + kvTable(sideTitle, sideRows, 'side') + '</div>';
  }
  const sign = fiscal => fiscal ? '<div class="sign"><div class="stamp">' + L('Supplier signature & stamp', 'توقيع وختم المورّد') + '</div><div class="stamp">' + L('Received by (name & signature)', 'المستلم (الاسم والتوقيع)') + '</div><div class="stamp">' + L('Date', 'التاريخ') + '</div></div>'
    : '<div class="sign"><div>' + L('Signature', 'التوقيع') + '</div><div>' + L('Name', 'الاسم') + '</div><div>' + L('Date', 'التاريخ') + '</div></div>';
  const foot = () => '<div class="foot">' + CONTACT + L('Kuwait', 'الكويت') + (LICENCE ? '<div class="lic">' + L('Commercial licence No.', 'رقم الترخيص التجاري') + ' <span class="num">' + esc(LICENCE) + '</span></div>' : '') + '</div>';
  const notes = (items, lead) => '<div class="notes"><h4>' + L('Notes', 'ملاحظات') + '</h4>' + (lead ? '<p>' + esc(lead) + '</p>' : '') + '<ul>' + items.map(x => '<li>' + x + '</li>').join('') + '</ul></div>';
  const steps = list => '<div class="steps">' + list.map((x, i) => '<div><b>' + (i + 1) + '</b><span><span class="t">' + x[0] + '</span><span class="d">' + x[1] + '</span></span></div>').join('') + '</div>';
  // fiscal = invoice / payment request: Arabic is always shown (alone, or with English beside it)
  const page = (title, body, fiscal) => '<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>' + esc(title) + '</title><style>' + CSS + '</style>' +
    '<script>var FISCAL=' + (fiscal ? 'true' : 'false') + ';function setLang(m){if(FISCAL&&m==="en")m="bi";var h=document.documentElement;h.setAttribute("data-mode",m);h.lang=m==="en"?"en":"ar";h.dir=m==="en"?"ltr":"rtl";var b=document.querySelectorAll(".lang button");for(var i=0;i<b.length;i++)b[i].className=b[i].getAttribute("data-l")===m?"on":"";try{localStorage.setItem(FISCAL?"ruf_doc_lang_f":"ruf_doc_lang",m)}catch(e){}}' +
    'document.addEventListener("DOMContentLoaded",function(){var m=null;try{m=localStorage.getItem(FISCAL?"ruf_doc_lang_f":"ruf_doc_lang")}catch(e){}setLang(m==="ar"||m==="bi"||m==="en"?m:(FISCAL?"bi":"en"))});<\/script></head><body>' +
    '<div class="actions"><div class="lang">' + (fiscal ? '' : '<button data-l="en" onclick="setLang(\'en\')">English</button>') + '<button data-l="ar" onclick="setLang(\'ar\')">عربي</button><button data-l="bi" onclick="setLang(\'bi\')">عربي + English</button></div><button class="sec" onclick="window.close()">' + L('Close', 'إغلاق') + '</button><button onclick="window.print()">' + L('Print / Save as PDF', 'طباعة / حفظ PDF') + '</button></div><div class="sheet">' + body + sign(fiscal) + foot() + '</div></body></html>';
  const statusPill = pay => '<span class="pill ' + esc(pay.status) + '">' + L(STATUS[pay.status][0], STATUS[pay.status][1]) + '</span>';
  const pct = pay => (Math.round(pay.pct * 10) / 10) + '%';
  const itemsTable = items => '<table class="items"><tr><th>' + L('Description', 'الوصف') + '</th><th class="c">' + L('Qty', 'الكمية') + '</th><th class="c">' + L('Unit', 'الوحدة') + '</th><th class="c">' + L('Price (KWD)', 'السعر (د.ك)') + '</th><th class="c">' + L('Total (KWD)', 'الإجمالي (د.ك)') + '</th></tr>' +
    items.map(it => '<tr><td>' + esc(it.desc) + '</td><td class="c">' + esc(it.qty) + '</td><td class="c">' + esc(it.unit) + '</td><td class="r">' + num(it.price) + '</td><td class="r"><b>' + num((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)) + '</b></td></tr>').join('') + '</table>';
  const totTable = rows => '<table class="tot">' + rows.map(r => '<tr' + (r[2] ? ' class="main"' : '') + '><td class="' + (r[2] ? '' : 'k') + '">' + r[0] + '</td><td class="v">' + r[1] + '</td></tr>').join('') + '</table>';
  const sumRows = t => [[L('Subtotal', 'المجموع'), num(t.sub)], [L('Discount (KWD)', 'قيمة الخصم'), num(t.disc || 0)]];

  function quotation(d) {
    const t = d.totals, q = d.quote, bal = (Number(t.total) || 0) - (Number(t.deposit) || 0), dep = (q.depositPct || 0) + '%';
    let b = head(d, 'Quotation', 'عرض سعر', [[L('Date', 'التاريخ'), fmt(q.date)], [L('Quote No.', 'رقم العرض'), esc(q.number) + (q.version > 1 ? ' · v' + esc(q.version) : '')], [L('Valid until', 'صالح حتى'), fmt(q.validUntil)]],
      L('Summary', 'الملخص'), [[L('Total (KWD)', 'الإجمالي (د.ك)'), num(t.total)], [L('Deposit ' + dep, 'دفعة مقدمة ' + dep), num(t.deposit)], [L('Balance', 'المتبقي'), num(bal)]].concat(q.duration ? [[L('Duration', 'المدة'), esc(q.duration)]] : []));
    b += itemsTable(d.items);
    const ns = [L('Prices in Kuwaiti Dinar (KWD).', 'الأسعار بالدينار الكويتي.'), L('This quotation is valid until ' + fmt(q.validUntil) + '.', 'عرض السعر ساري حتى ' + fmt(q.validUntil) + '.')]
      .concat(q.included ? ['<b>' + L('Included', 'يشمل') + ':</b> ' + esc(q.included)] : []).concat(q.excluded ? ['<b>' + L('Not included', 'لا يشمل') + ':</b> ' + esc(q.excluded)] : []);
    b += '<div class="end">' + notes(ns, q.note) + totTable(sumRows(t).concat([[L('Total (KWD)', 'الإجمالي (د.ك)'), num(t.total), 1]])) + '</div>';
    b += steps([[L('Approve', 'الموافقة'), L('Sign below or approve online.', 'وقّع أدناه أو وافق عبر الرابط.')], [L('Pay the deposit', 'دفع المقدم'), L(dep + ' — ' + num(t.deposit) + ' KWD', dep + ' — ' + num(t.deposit) + ' د.ك')], [L('We start', 'نبدأ العمل'), q.duration ? L('Ready in about ' + q.duration + '.', 'المدة المتوقعة: ' + esc(q.duration)) : L('We confirm your schedule.', 'نؤكد لك الجدول الزمني.')]]);
    const custom = q.terms != null && String(q.terms).trim() && String(q.terms).trim() !== defaultTerms(q.depositPct).join('\n');
    const tl = custom ? String(q.terms).split('\n').map(x => x.trim()).filter(Boolean).map(x => esc(x)) : (q.terms != null && !String(q.terms).trim() ? [] : TERMS(q.depositPct || 50).map(x => L(x[0], x[1])));
    warrantyLines(q).forEach(x => tl.push(x));
    if (tl.length) b += '<div class="terms"><h4>' + L('Terms & conditions', 'الشروط والأحكام') + '</h4><ol>' + tl.map(x => '<li>' + x + '</li>').join('') + '</ol></div>';
    return page('Quotation ' + q.number, b);
  }

  function invoice(d) {
    const t = d.totals, inv = d.invoice;
    let b = head(d, 'Invoice', 'فاتورة', [[L('Date', 'التاريخ'), fmt(inv.date)], [L('Invoice No.', 'رقم الفاتورة'), esc(inv.number)]].concat(d.quoteNumber ? [[L('Ref. Quote No.', 'رقم عرض السعر'), esc(d.quoteNumber)]] : []),
      L('Summary', 'الملخص'), [[L('Total (KWD)', 'الإجمالي (د.ك)'), num(t.total)], [L('Delivery date', 'تاريخ التسليم'), inv.delivery ? fmt(inv.delivery) : L('To be agreed', 'يحدد لاحقاً')], [L('Condition', 'الحالة'), L('New, made to order', 'جديد، حسب الطلب')]]);
    b += itemsTable(d.items);
    b += '<div class="end">' + notes([L('All amounts in Kuwaiti Dinar (KWD).', 'جميع المبالغ بالدينار الكويتي.'), L('Payment by bank transfer, KNET or cash.', 'الدفع عن طريق التحويل البنكي أو كي نت أو نقداً.')], inv.note) +
      totTable(sumRows(t).concat([[L('Total (KWD)', 'الإجمالي (د.ك)'), num(t.total), 1]])) + '</div>';
    return page('Invoice ' + inv.number, b, true);
  }

  function statement(d) {                      // payment request: what was agreed, what was paid, what is due now
    const pay = d.pay, inv = d.invoice;
    let b = head(d, 'Payment request', 'طلب دفعة', [[L('Ref. Quote No.', 'رقم عرض السعر'), esc(d.quoteNumber || '—')], [L('Date', 'التاريخ'), fmt(d.today)], [L('Request No.', 'رقم الطلب'), esc(String(inv.number).replace('INV', 'PR'))]],
      L('Payment status', 'حالة الدفع'), [[L('Status', 'الحالة'), statusPill(pay)], [L('Paid', 'المدفوع'), pct(pay) + '<div class="prog"><i style="width:' + Math.max(0, Math.min(100, pay.pct)) + '%"></i></div>'], [L('Remaining', 'المتبقي'), num(pay.remaining)]]);
    b += '<table class="items"><tr><th>' + L('Description', 'الوصف') + '</th><th class="c">' + L('Date', 'التاريخ') + '</th><th class="c">' + L('Status', 'الحالة') + '</th><th class="c">' + L('Amount (KWD)', 'المبلغ (د.ك)') + '</th></tr>' +
      '<tr class="sec"><td colspan="4">' + L('Contract value', 'قيمة العقد') + '</td></tr><tr><td>' + L('Total contract value' + (d.quoteNumber ? ' — as per Quotation ' + d.quoteNumber : ''), 'إجمالي قيمة العقد' + (d.quoteNumber ? ' حسب عرض السعر ' + esc(d.quoteNumber) : '')) + '</td><td class="c">' + fmt(inv.date) + '</td><td class="c">' + L('Agreed', 'متفق عليه') + '</td><td class="r"><b>' + num(pay.total) + '</b></td></tr>' +
      '<tr class="sec"><td colspan="4">' + L('Payments received', 'الدفعات المستلمة') + '</td></tr>' +
      (d.payments.length ? d.payments.map((p, i) => '<tr><td>' + (p.note ? esc(p.note) : i === 0 ? L('1st payment — Deposit', 'الدفعة الأولى — عربون') : L('Payment ' + (i + 1), 'الدفعة ' + (i + 1))) + (p.method ? ' · ' + esc(p.method) : '') + '</td><td class="c">' + fmt(p.date) + '</td><td class="c">' + L('Paid', 'مدفوع') + '</td><td class="r"><b>' + num(p.amount) + '</b></td></tr>').join('')
        : '<tr class="empty"><td colspan="4">' + L('No payments received yet', 'لا توجد دفعات مستلمة') + '</td></tr>') +
      '<tr class="sub"><td colspan="3" class="r">' + L('Total paid', 'إجمالي المدفوع') + '</td><td class="r">' + num(pay.paid) + '</td></tr>' +
      '<tr class="sec"><td colspan="4">' + L('Remaining balance', 'المبلغ المتبقي') + '</td></tr><tr><td>' + L('Remaining balance due', 'الرصيد المتبقي المستحق') + '</td><td class="c">—</td><td class="c">' + L('Due', 'مستحق') + '</td><td class="r"><b>' + num(pay.remaining) + '</b></td></tr></table>';
    b += '<div class="end">' + notes([L('All amounts in Kuwaiti Dinar (KWD).', 'جميع المبالغ بالدينار الكويتي.')].concat(d.quoteNumber ? [L('This request is based on Quotation ' + d.quoteNumber + '.', 'هذا الطلب مبني على عرض السعر ' + esc(d.quoteNumber) + '.')] : []).concat([L('Payment by bank transfer, KNET or cash.', 'الدفع عن طريق التحويل البنكي أو كي نت أو نقداً.')])) +
      totTable([[L('Contract total', 'إجمالي العقد'), num(pay.total)], [L('Total paid', 'المدفوع'), num(pay.paid)], [L('Paid %', 'النسبة'), pct(pay)], [L('Remaining (KWD)', 'المتبقي (د.ك)'), num(pay.remaining), 1]]) + '</div>';
    return page('Payment request ' + inv.number, b, true);
  }

  // Opens the sheet in a new tab; the person prints or saves it as a PDF from there.
  function open(html) {
    const w = window.open('', '_blank');
    if (!w) return false;
    w.document.open(); w.document.write(html); w.document.close();
    return true;
  }
  return { invoice, statement, quotation, open, STATUS, kwd, fmt, defaultTerms };
})();

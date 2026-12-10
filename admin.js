/* ============================================================
   لوحة الإدارة
   - دخول بكلمة سر
   - إدارة المخزون: إضافة صنف، تعديل الكمية وسعر الشراء وسعر البيع والحد الأدنى
   - سجل المبيعات بالتاريخ والوقت بالثانية، بفلتر يوم/فترة، والإجمالي وعدد الفواتير
   - عرض الفاتورة كاملة وطباعتها
   - حالة التفعيل وإدخال الكود وتغيير كلمة السر
   ============================================================ */

import * as db from './db.js';
import { money, fmt, escapeHtml, toast, uid } from './util.js';
import { ean13CheckDigit } from './barcode.js';
import { KINDS, CONTACT_NAME, CONTACT_PHONE, licenseLabel } from './license.js';

const A = { authed: false, tab: 'stock', search: '', from: '', to: '', quick: 'today' };

let ctx = {
  getLicense: () => ({ state: 'demo', mode: 'demo', locked: false }),
  onDataChanged: async () => {},
  activate: async () => ({ ok: false, message: '' }),
  changePassword: async () => ({ ok: false, message: '' }),
  isLocked: () => false,
  printSale: () => {}
};

export function initAdmin(context) { ctx = { ...ctx, ...context }; }
export function isAuthed() { return A.authed; }
export function logout() { A.authed = false; renderAdmin(); }

const pad = n => String(n).padStart(2, '0');

/** تاريخ ووقت بالثانية */
export function stamp(ts) {
  const d = new Date(ts);
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() +
    ' — ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

const todayStr = (offset = 0) => {
  const d = new Date(Date.now() + offset * 86400000);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};

function rangeFor(quick) {
  if (quick === 'today') return { from: todayStr(0), to: todayStr(0) };
  if (quick === 'yesterday') return { from: todayStr(-1), to: todayStr(-1) };
  if (quick === 'week') return { from: todayStr(-6), to: todayStr(0) };
  if (quick === 'month') return { from: todayStr(-29), to: todayStr(0) };
  return { from: '', to: '' };
}

function inRange(sale, from, to) {
  const d = new Date(sale.ts);
  const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

/* ============================================================
   الرسم
   ============================================================ */
export async function renderAdmin() {
  const root = document.getElementById('adminBody');
  if (!root) return;
  if (!A.authed) { root.innerHTML = gateHtml(); wireGate(root); return; }

  const [products, sales, settings] = await Promise.all([
    db.getAll('products'), db.getAll('sales'), db.getSettings()
  ]);
  const lic = ctx.getLicense();
  const locked = !!lic.locked;

  const head =
    '<div class="admin-head">' +
      '<div><h2>لوحة الإدارة</h2><p class="muted small">' + escapeHtml(settings.shopName || 'المحل') +
        ' — ' + escapeHtml(licenseLabel(lic)) + '</p></div>' +
      '<button class="btn btn-ghost btn-sm" data-a="logout">خروج</button>' +
    '</div>' +
    '<div class="tabs admin-tabs">' +
      ['stock:المخزون', 'sales:المبيعات', 'license:التفعيل'].map(t => {
        const [k, label] = t.split(':');
        return '<button class="tab' + (A.tab === k ? ' active' : '') + '" data-a="tab" data-tab="' + k + '">' + label + '</button>';
      }).join('') +
    '</div>';

  let body = '';
  if (A.tab === 'stock') body = stockHtml(products, locked);
  else if (A.tab === 'sales') body = salesHtml(sales);
  else body = licenseHtml(lic, settings, locked);

  root.innerHTML = head + body;
  wirePanel(root, products);
}

function gateHtml() {
  return '<div class="card gate-card">' +
    '<h2>لوحة الإدارة</h2>' +
    '<p class="muted">ادخل كلمة السر عشان تشوف المخزون والمبيعات.</p>' +
    '<label class="field"><span>كلمة السر</span><input id="adminPass" class="input" type="password" inputmode="numeric" autocomplete="current-password"></label>' +
    '<button class="btn btn-primary btn-lg" data-a="login">دخول</button>' +
    '<p class="muted small" id="gateMsg"></p>' +
    '</div>';
}

/* ---------------- المخزون ---------------- */
function stockHtml(products, locked) {
  const q = A.search.trim().toLowerCase();
  const list = products
    .filter(p => !q || (p.name + ' ' + (p.barcode || '') + ' ' + (p.category || '')).toLowerCase().includes(q))
    .sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.name.localeCompare(b.name));
  const low = products.filter(p => (p.stock || 0) <= (p.lowStock == null ? 10 : p.lowStock));
  const stockValue = products.reduce((a, p) => a + (p.cost || 0) * (p.stock || 0), 0);

  const kpis =
    '<div class="kpis kpis-admin">' +
      kpi('أصناف', fmt(products.length)) +
      kpi('تحت الحد الأدنى', fmt(low.length), low.length ? 'warn' : '') +
      kpi('قيمة المخزون بسعر الشراء', money(stockValue)) +
    '</div>';

  const cats = Array.from(new Set(products.map(p => p.category).filter(Boolean)));
  const addForm = locked ? '<div class="card muted">النسخة في وضع القراءة فقط — التعديل مقفول لحد التفعيل.</div>' :
    '<details class="card add-card"' + (products.length ? '' : ' open') + '>' +
      '<summary><strong>+ إضافة صنف جديد</strong></summary>' +
      '<div class="form-grid">' +
        '<label class="field"><span>اسم الصنف</span><input id="apName" class="input" placeholder="مثال: أرز مصري ١ كيلو"></label>' +
        '<label class="field"><span>القسم</span><input id="apCat" class="input" list="catList" placeholder="بقالة"><datalist id="catList">' +
          cats.map(c => '<option value="' + escapeHtml(c) + '">').join('') + '</datalist></label>' +
        '<label class="field"><span>سعر الشراء</span><input id="apCost" class="input" type="number" min="0" step="0.25" inputmode="decimal"></label>' +
        '<label class="field"><span>سعر البيع</span><input id="apPrice" class="input" type="number" min="0" step="0.25" inputmode="decimal"></label>' +
        '<label class="field"><span>الكمية</span><input id="apStock" class="input" type="number" min="0" step="1" inputmode="numeric" value="0"></label>' +
        '<label class="field"><span>الحد الأدنى للتنبيه</span><input id="apLow" class="input" type="number" min="0" step="1" inputmode="numeric" value="10"></label>' +
        '<label class="field"><span>الباركود (سيبه فاضي ويتولّد)</span><input id="apBarcode" class="input" dir="ltr" inputmode="numeric" placeholder="تلقائي"></label>' +
      '</div>' +
      '<button class="btn btn-primary" data-a="add">حفظ الصنف</button>' +
    '</details>';

  const rows = list.map(p => {
    const isLow = (p.stock || 0) <= (p.lowStock == null ? 10 : p.lowStock);
    return '<tr' + (isLow ? ' class="row-low"' : '') + '>' +
      '<td class="cell-name"><strong>' + escapeHtml(p.name) + '</strong>' +
        '<div class="muted small">' + escapeHtml(p.category || '') + ' · ' + escapeHtml(p.barcode || 'بدون باركود') + '</div></td>' +
      '<td><input class="input input-xs num" type="number" step="0.25" min="0" value="' + (p.cost || 0) + '" data-id="' + p.id + '" data-f="cost"' + (locked ? ' disabled' : '') + '></td>' +
      '<td><input class="input input-xs num" type="number" step="0.25" min="0" value="' + (p.price || 0) + '" data-id="' + p.id + '" data-f="price"' + (locked ? ' disabled' : '') + '></td>' +
      '<td><input class="input input-xs num' + (isLow ? ' input-warn' : '') + '" type="number" step="1" min="0" value="' + (p.stock || 0) + '" data-id="' + p.id + '" data-f="stock"' + (locked ? ' disabled' : '') + '></td>' +
      '<td><input class="input input-xs num" type="number" step="1" min="0" value="' + (p.lowStock == null ? 10 : p.lowStock) + '" data-id="' + p.id + '" data-f="lowStock"' + (locked ? ' disabled' : '') + '></td>' +
      '<td>' + (locked ? '' : '<button class="btn btn-ghost btn-sm" data-a="del" data-id="' + p.id + '" title="حذف الصنف">حذف</button>') + '</td>' +
      '</tr>';
  }).join('');

  return kpis + addForm +
    '<div class="card">' +
      '<div class="row gap between">' +
        '<input id="adminSearch" class="input input-sm" type="search" placeholder="ابحث بالاسم أو الباركود…" value="' + escapeHtml(A.search) + '">' +
        '<span class="muted small">' + fmt(list.length) + ' صنف</span>' +
      '</div>' +
      '<div class="table-wrap"><table class="admin-table">' +
        '<thead><tr><th>الصنف</th><th>شراء</th><th>بيع</th><th>الكمية</th><th>الحد الأدنى</th><th></th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>' +
      (locked ? '' : '<p class="muted small">أي تعديل في الكمية أو الأسعار بيتحفظ لوحده أول ما تخرج من الخانة.</p>') +
    '</div>';
}

function kpi(label, value, cls) {
  return '<div class="kpi ' + (cls || '') + '"><div class="kpi-label">' + escapeHtml(label) + '</div><div class="kpi-value">' + value + '</div></div>';
}

/* ---------------- المبيعات ---------------- */
function salesHtml(sales) {
  const from = A.from, to = A.to;
  const filtered = sales.filter(s => inRange(s, from, to)).sort((a, b) => b.ts - a.ts);
  const total = filtered.reduce((a, s) => a + (s.total || 0), 0);
  const profit = filtered.reduce((a, s) => a + ((s.total || 0) - (s.costTotal || 0)), 0);
  const avg = filtered.length ? total / filtered.length : 0;

  const quickBtns = [['today', 'اليوم'], ['yesterday', 'أمس'], ['week', 'آخر ٧ أيام'], ['month', 'آخر ٣٠ يوم'], ['all', 'الكل']]
    .map(([k, label]) => '<button class="tab' + (A.quick === k ? ' active' : '') + '" data-a="quick" data-q="' + k + '">' + label + '</button>').join('');

  const rows = filtered.slice(0, 400).map(s =>
    '<tr>' +
      '<td class="cell-name"><strong>' + stamp(s.ts) + '</strong>' +
        '<div class="muted small">فاتورة ' + escapeHtml(s.id.slice(-8)) + ' · ' + fmt((s.items || []).reduce((a, it) => a + it.qty, 0)) + ' قطعة</div></td>' +
      '<td>' + money(s.total) + '</td>' +
      '<td class="muted small">' + escapeHtml(methodLabel(s.method)) + '</td>' +
      '<td><button class="btn btn-soft btn-sm" data-a="show" data-id="' + s.id + '">الفاتورة</button></td>' +
    '</tr>').join('');

  return '<div class="tabs">' + quickBtns + '</div>' +
    '<div class="card">' +
      '<div class="form-grid form-grid-2">' +
        '<label class="field"><span>من تاريخ</span><input id="fFrom" class="input" type="date" value="' + from + '"></label>' +
        '<label class="field"><span>إلى تاريخ</span><input id="fTo" class="input" type="date" value="' + to + '"></label>' +
      '</div>' +
      '<button class="btn btn-soft" data-a="apply">تطبيق الفلتر</button>' +
    '</div>' +
    '<div class="kpis kpis-admin">' +
      kpi('إجمالي المبيعات', money(total)) +
      kpi('عدد الفواتير', fmt(filtered.length)) +
      kpi('متوسط الفاتورة', money(avg)) +
      kpi('الربح التقديري', money(profit)) +
    '</div>' +
    '<div class="card">' +
      '<div class="table-wrap"><table class="admin-table">' +
        '<thead><tr><th>التاريخ والوقت</th><th>المبلغ</th><th>الدفع</th><th></th></tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="4" class="muted">مفيش فواتير في الفترة دي.</td></tr>') + '</tbody>' +
      '</table></div>' +
      (filtered.length > 400 ? '<p class="muted small">بيتم عرض أول ٤٠٠ فاتورة من ' + fmt(filtered.length) + '.</p>' : '') +
    '</div>';
}

function methodLabel(m) {
  return ({ cash: 'كاش', vodafone: 'فودافون كاش', instapay: 'إنستاباي', card: 'بطاقة' })[m] || m || '';
}

/* ---------------- التفعيل ---------------- */
function licenseHtml(lic, settings, locked) {
  const statusCls = lic.state === 'active' ? 'ok' : (lic.state === 'demo' ? '' : 'warn');
  const stateLine = lic.state === 'demo' ? 'دي نسخة العرض للشرح — مفتوحة من غير كود ومكتوب عليها «نسخة تجريبية».'
    : lic.state === 'active' ? 'النسخة مفعّلة لحد ' + stamp(lic.expiresAt) + ' (باقي ' + lic.daysLeft + ' يوم).'
    : lic.state === 'expired' ? 'انتهت الفترة. البيانات كلها محفوظة زي ما هي، والاستخدام رجع بعد التفعيل.'
    : 'النسخة مقفولة ومحتاجة كود تفعيل عشان تشتغل.';

  const activationBox = lic.mode === 'shop' ?
    '<div class="card">' +
      '<h3>كود التفعيل</h3>' +
      '<p class="muted small">كود التجربة بيفتح ٧ أيام، وكود الدفع بيفتح سنة كاملة. الكود بيخص الجهاز ده بس.</p>' +
      '<label class="field"><span>كود التفعيل</span><input id="actCode" class="input" dir="ltr" placeholder="BGD-XXXX-XXXX-XXXX"></label>' +
      '<button class="btn btn-primary" data-a="activate">تفعيل</button>' +
      '<p class="muted small" id="actMsg"></p>' +
    '</div>' : '';

  return '<div class="card kpi ' + statusCls + '">' +
      '<h3>' + escapeHtml(licenseLabel(lic)) + '</h3>' +
      '<p class="muted">' + escapeHtml(stateLine) + '</p>' +
      (lic.state === 'expired' ? '<p class="warn-text">انتهت التجربة — كلم ' + CONTACT_NAME + ' للتفعيل: <strong dir="ltr">' + CONTACT_PHONE + '</strong></p>' : '') +
    '</div>' +
    (lic.mode === 'shop' ? '<div class="card"><h3>معرّف الجهاز</h3>' +
      '<p class="muted small">ابعت الرقم ده لـ' + CONTACT_NAME + ' وهو يبعتلك الكود.</p>' +
      '<div class="device-id" dir="ltr">' + escapeHtml(lic.deviceId || '—') + '</div>' +
      '<button class="btn btn-soft btn-sm" data-a="copy">نسخ المعرّف</button></div>' : '') +
    activationBox +
    '<div class="card">' +
      '<h3>تغيير كلمة سر الإدارة</h3>' +
      '<div class="form-grid form-grid-2">' +
        '<label class="field"><span>كلمة السر الحالية</span><input id="pwOld" class="input" type="password"></label>' +
        '<label class="field"><span>كلمة السر الجديدة</span><input id="pwNew" class="input" type="password"></label>' +
      '</div>' +
      '<button class="btn btn-soft" data-a="pwd">تغيير</button>' +
      '<p class="muted small" id="pwMsg"></p>' +
    '</div>' +
    '<div class="card">' +
      '<h3>ملاحظة للمحل</h3>' +
      '<p class="muted small">بيانات المحل (أصناف، فواتير، مخزون) محفوظة على الجهاز نفسه في IndexedDB، ومابتتمسحش وقت القفل. خد نسخة احتياطية من الإعدادات كل فترة.</p>' +
    '</div>';
}

/* ============================================================
   الأحداث
   ============================================================ */
function wireGate(root) {
  const go = async () => {
    const pass = (root.querySelector('#adminPass').value || '').trim();
    const settings = await db.getSettings();
    const real = String(settings.adminPassword || '1234');
    if (pass === real) { A.authed = true; await renderAdmin(); }
    else { const m = root.querySelector('#gateMsg'); if (m) m.textContent = 'كلمة السر غلط.'; }
  };
  root.querySelectorAll('[data-a="login"]').forEach(b => b.onclick = go);
  const inp = root.querySelector('#adminPass');
  if (inp) inp.onkeydown = e => { if (e.key === 'Enter') go(); };
}

function wirePanel(root, products) {
  root.querySelectorAll('[data-a="logout"]').forEach(b => b.onclick = () => { A.authed = false; renderAdmin(); });

  root.querySelectorAll('[data-a="tab"]').forEach(b => b.onclick = () => { A.tab = b.dataset.tab; renderAdmin(); });

  root.querySelectorAll('[data-a="quick"]').forEach(b => b.onclick = () => {
    A.quick = b.dataset.q; const r = rangeFor(A.quick); A.from = r.from; A.to = r.to; renderAdmin();
  });

  root.querySelectorAll('[data-a="apply"]').forEach(b => b.onclick = () => {
    A.from = (root.querySelector('#fFrom') || {}).value || '';
    A.to = (root.querySelector('#fTo') || {}).value || '';
    A.quick = 'custom';
    renderAdmin();
  });

  const search = root.querySelector('#adminSearch');
  if (search) search.oninput = () => {
    A.search = search.value;
    clearTimeout(search._t);
    search._t = setTimeout(() => renderAdmin(), 200);
  };

  root.querySelectorAll('[data-f]').forEach(inp => {
    inp.onchange = async () => {
      if (ctx.isLocked()) { toast('النسخة في وضع القراءة فقط', 'warn'); renderAdmin(); return; }
      const p = products.find(x => x.id === inp.dataset.id);
      if (!p) return;
      const field = inp.dataset.f;
      const val = Number(inp.value);
      if (!isFinite(val) || val < 0) { toast('قيمة غير صحيحة', 'warn'); return; }
      const before = p[field];
      p[field] = field === 'stock' || field === 'lowStock' ? Math.round(val) : val;
      await db.put('products', p);
      if (field === 'stock' && before !== p.stock) {
        await db.put('movements', {
          id: uid('mov'), ts: Date.now(), productId: p.id, productName: p.name,
          type: p.stock > before ? 'in' : 'adjust', qty: Math.abs(p.stock - before),
          note: 'تعديل من لوحة الإدارة', ref: 'admin'
        });
      }
      await ctx.onDataChanged();
      toast('اتحفظ', 'ok');
    };
  });

  root.querySelectorAll('[data-a="del"]').forEach(b => b.onclick = async () => {
    if (ctx.isLocked()) { toast('النسخة في وضع القراءة فقط', 'warn'); return; }
    const p = products.find(x => x.id === b.dataset.id);
    if (!p) return;
    if (!confirm('تحذف «' + p.name + '» من الأصناف؟')) return;
    await db.del('products', p.id);
    await ctx.onDataChanged();
    toast('اتحذف', 'ok');
    renderAdmin();
  });

  root.querySelectorAll('[data-a="add"]').forEach(b => b.onclick = async () => {
    if (ctx.isLocked()) { toast('النسخة في وضع القراءة فقط', 'warn'); return; }
    const v = id => (root.querySelector('#' + id) || {}).value || '';
    const name = v('apName').trim();
    const price = Number(v('apPrice'));
    if (!name) { toast('اكتب اسم الصنف', 'warn'); return; }
    if (!(price > 0)) { toast('اكتب سعر البيع', 'warn'); return; }
    let barcode = v('apBarcode').trim();
    if (!barcode) {
      const body = '2' + String(Math.floor(Math.random() * 1e10)).padStart(10, '0');
      barcode = body + ean13CheckDigit(body);
    }
    const product = {
      id: uid('p'), name, category: v('apCat').trim() || 'أخرى',
      cost: Number(v('apCost')) || 0, price,
      stock: Math.round(Number(v('apStock')) || 0),
      lowStock: Math.round(Number(v('apLow')) || 10),
      barcode, aliases: [name.split(' ')[0]].filter(a => a && a.length > 2),
      unit: 'قطعة', active: true, createdAt: Date.now()
    };
    await db.put('products', product);
    if (product.stock > 0) {
      await db.put('movements', {
        id: uid('mov'), ts: Date.now(), productId: product.id, productName: product.name,
        type: 'in', qty: product.stock, note: 'رصيد افتتاحي', ref: 'admin'
      });
    }
    await ctx.onDataChanged();
    toast('اتضاف الصنف', 'ok');
    renderAdmin();
  });

  root.querySelectorAll('[data-a="show"]').forEach(b => b.onclick = () => openSale(b.dataset.id));

  root.querySelectorAll('[data-a="activate"]').forEach(b => b.onclick = async () => {
    const code = (root.querySelector('#actCode') || {}).value || '';
    const r = await ctx.activate(code);
    const m = root.querySelector('#actMsg');
    if (m) m.textContent = r.message;
    if (r.ok) { toast(r.message, 'ok'); await ctx.onDataChanged(); renderAdmin(); }
  });

  root.querySelectorAll('[data-a="pwd"]').forEach(b => b.onclick = async () => {
    const oldP = (root.querySelector('#pwOld') || {}).value || '';
    const newP = (root.querySelector('#pwNew') || {}).value || '';
    const r = await ctx.changePassword(oldP, newP);
    const m = root.querySelector('#pwMsg');
    if (m) m.textContent = r.message;
    if (r.ok) toast('اتغيرت كلمة السر', 'ok');
  });

  root.querySelectorAll('[data-a="copy"]').forEach(b => b.onclick = async () => {
    const id = (root.querySelector('.device-id') || {}).textContent || '';
    try { await navigator.clipboard.writeText(id.trim()); toast('اتنسخ', 'ok'); }
    catch { toast('انسخه بإيدك: ' + id.trim(), 'warn'); }
  });
}

/* ---------------- فاتورة كاملة ---------------- */
export async function openSale(id) {
  const sale = await db.get('sales', id);
  if (!sale) return;
  const settings = await db.getSettings();
  const rows = (sale.items || []).map(it =>
    '<tr><td>' + escapeHtml(it.name) + (it.note ? '<div class="muted small">' + escapeHtml(it.note) + '</div>' : '') + '</td>' +
    '<td>' + fmt(it.qty) + '</td><td>' + money(it.price) + '</td><td>' + money(it.price * it.qty) + '</td></tr>'
  ).join('');
  const card = document.getElementById('modalCard');
  card.innerHTML =
    '<div class="modal-head"><h3>فاتورة ' + escapeHtml(sale.id.slice(-8)) + '</h3>' +
      '<button class="btn btn-ghost btn-sm" data-close="1">✕</button></div>' +
    '<div class="muted small">' + stamp(sale.ts) + '</div>' +
    '<div class="table-wrap"><table class="admin-table receipt-table">' +
      '<thead><tr><th>الصنف</th><th>كمية</th><th>سعر</th><th>إجمالي</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<div class="pay-total"><div class="row between"><span>الإجمالي</span><strong>' + money(sale.total) + '</strong></div>' +
      '<div class="row between muted small"><span>طريقة الدفع</span><span>' + escapeHtml(methodLabel(sale.method)) + '</span></div>' +
      (sale.method === 'cash' ? '<div class="row between muted small"><span>المدفوع / الباقي</span><span>' + money(sale.paid) + ' / ' + money(sale.change) + '</span></div>' : '') +
    '</div>' +
    '<div class="modal-actions"><button class="btn btn-soft" id="btnAdminPrint">طباعة</button>' +
      '<button class="btn btn-primary" data-close="1">إغلاق</button></div>';
  document.getElementById('modal').hidden = false;
  card.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { document.getElementById('modal').hidden = true; });
  const pr = card.querySelector('#btnAdminPrint');
  if (pr) pr.onclick = () => ctx.printSale(sale, settings);
}

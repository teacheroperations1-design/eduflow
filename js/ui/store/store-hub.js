// Points store — admin: catalog/orders/settings · student: balance, gifts, my orders.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import * as store from '../../domain/store-shop.js';
import * as points from '../../domain/points.js';

const state = { tab: 'items', status: 'pending' };
const STATUS = { pending: ['warn', 'مستني'], approved: ['info', 'مقبول'], delivered: ['ok', 'اتسلّم'], rejected: ['bad', 'مرفوض'] };

/* ================= admin ================= */
export async function mountStoreHub(el, opts = {}){
  const tabs = [['items', '🎁 الهدايا'], ['orders', '📦 الطلبات'], ['settings', '⚙️ الإعدادات']];
  const orders = store.listOrders();
  const pending = orders.filter(o => o.status === 'pending').length;
  el.innerHTML = `<div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}${t === 'orders' && pending ? ' <span class="badge num">' + pending + '</span>' : ''}</button>`).join('')}</div></div><div id="soBody"></div>`;
  const rerender = () => mountStoreHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  const body = el.querySelector('#soBody');
  if(state.tab === 'items') renderItems(body, rerender);
  else if(state.tab === 'orders') renderOrders(body, orders, rerender);
  else renderSettings(body, orders, rerender);
}

function renderItems(body, rerender){
  const items = store.listItems(false);
  body.innerHTML = `<div class="hub-toolbar"><div class="hub-meta" style="flex:1"><span class="chip num">${items.length}</span> هدية</div><button class="btn btn-primary btn-sm" data-new-item>➕ هدية جديدة</button></div>
    ${items.length ? `<div class="hub-grid">${items.map(i => `<div class="card st-item ${i.active === false ? 'is-off' : ''}">
      <div class="st-icon">${esc(i.icon || '🎁')}</div><b>${esc(i.title)}</b><p class="hub-muted">${esc(i.desc || '')}</p>
      <div class="st-cost"><b class="num">${i.pointsCost}</b> نقطة</div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-edit="${esc(i.id)}">تعديل</button>
        <button class="btn btn-ghost btn-sm" data-toggle="${esc(i.id)}">${i.active === false ? 'تفعيل' : 'إيقاف'}</button>
        <button class="btn btn-danger btn-sm" data-del="${esc(i.id)}">حذف</button></div></div>`).join('')}</div>`
      : '<div class="card empty"><span class="ico">🎁</span>مفيش هدايا — ضيف أول هدية عشان الطلاب يستبدلوا نقاطهم.</div>'}`;
  body.querySelector('[data-new-item]').onclick = () => itemModal(null, rerender);
  body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => itemModal(repo.get('storeCatalog', b.dataset.edit), rerender));
  body.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => {
    const i = repo.get('storeCatalog', b.dataset.toggle);
    store.saveItem({ ...i, active: i.active === false });
    toast.info(i.active === false ? 'اتفعّلت ✅' : 'اتوقفت'); rerender();
  });
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => openModal({
    title: 'حذف هدية', bodyHtml: modalNote('لو عليها طلبات مستنية الحذف هيترفض.'), submitLabel: 'حذف',
    onSubmit: (d, close) => { store.removeItem(b.dataset.del); close(true); toast.info('اتمسحت الهدية'); rerender(); }
  }));
}

function itemModal(item, onDone){
  openModal({
    title: item ? '✏️ تعديل هدية' : '🎁 هدية جديدة',
    bodyHtml: textField('اسم الهدية', 'title', 'text', item?.title || '', true) + textField('الأيقونة', 'icon', 'text', item?.icon || '🎁') +
      textField('تكلفة النقاط', 'pointsCost', 'number', item?.pointsCost ?? 50, true) + textareaField('الوصف', 'desc', 'تفاصيل الهدية…', 2) +
      `<div class="efx-field efx-check"><label for="f_active">متاحة</label><input id="f_active" type="checkbox" ${item?.active !== false ? 'checked' : ''}></div>`,
    submitLabel: 'حفظ',
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      store.saveItem({ id: item?.id, title: d.title, icon: d.icon, pointsCost: Number(d.pointsCost), desc: d.desc, active: R.querySelector('#f_active').checked });
      close(true); toast.success('اتحفظت الهدية 🎁'); onDone?.();
    }
  });
}

function renderOrders(body, orders, rerender){
  const list = state.status ? orders.filter(o => o.status === state.status) : orders;
  body.innerHTML = `<div class="bd-bar"><select class="input hub-f" id="soStatus"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${state.status === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>
    <div class="hub-meta" style="flex:1"><span class="chip num">${list.length}</span> طلب</div></div>
    ${list.length ? `<div class="card as-inbox">${list.map(o => {
      const [cls, label] = STATUS[o.status] || ['info', o.status];
      const s = repo.get('users', o.studentId);
      return `<div class="as-irow"><div><b>${esc(s?.name || 'طالب')} — ${esc(o.title)}</b>
        <div class="hub-muted"><span class="num">${o.points}</span> نقطة · <span class="num">${new Date(o.at).toLocaleString('ar-EG')}</span> · رصيد متاح <span class="num">${store.availablePoints(o.studentId)}</span></div></div>
        <div class="hub-row-actions"><span class="chip ${cls}">${label}</span>
          ${o.status === 'pending' ? `<button class="btn btn-success btn-sm" data-ok="${esc(o.id)}">اعتماد</button><button class="btn btn-danger btn-sm" data-no="${esc(o.id)}">رفض</button>` : ''}
          ${o.status === 'approved' ? `<button class="btn btn-primary btn-sm" data-deliver="${esc(o.id)}">اتسلّم ✅</button>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">📦</span>مفيش طلبات بالحالة دي</div>'}`;
  body.querySelector('#soStatus').onchange = e => { state.status = e.target.value; rerender(); };
  const act = (id, st, msg) => { try { store.setOrderStatus(id, st); toast.success(msg); if(st === 'delivered') confetti(90); rerender(); } catch(e){ toast.error(e.message); } };
  body.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => act(b.dataset.ok, 'approved', 'اتقبل الطلب واتخصمت النقاط 🎁'));
  body.querySelectorAll('[data-no]').forEach(b => b.onclick = () => act(b.dataset.no, 'rejected', 'اترفض ورجعت النقاط'));
  body.querySelectorAll('[data-deliver]').forEach(b => b.onclick = () => act(b.dataset.deliver, 'delivered', 'اتسلّمت الهدية ✅'));
}

function renderSettings(body, orders, rerender){
  const cfg = store.getStoreConfig();
  const spent = orders.filter(o => ['approved', 'delivered'].includes(o.status)).reduce((s, o) => s + o.points, 0);
  body.innerHTML = `<div class="card" style="max-width:620px"><div class="card-title">⚙️ إعدادات المتجر</div>
    <div class="efx-field efx-check"><label for="stOn">المتجر مفتوح للطلاب</label><input id="stOn" type="checkbox" ${cfg.enabled !== false ? 'checked' : ''}></div>
    ${modalNote('رصيد الطالب المتاح = رصيد النقاط − الطلبات المستنية. الخصم الفعلي بيحصل عند الاعتماد.')}
    <div class="kpi-grid"><div class="kpi"><span class="ico">🎁</span><div class="v num">${store.listItems(false).length}</div><div class="l">هدايا</div></div>
      <div class="kpi"><span class="ico">📦</span><div class="v num">${orders.length}</div><div class="l">طلبات</div></div>
      <div class="kpi"><span class="ico">✨</span><div class="v num">${spent}</div><div class="l">نقاط مستبدلة</div></div></div>
    <button class="btn btn-primary" data-save style="margin-top:14px">💾 حفظ</button></div>`;
  body.querySelector('[data-save]').onclick = () => { store.setStoreConfig({ enabled: body.querySelector('#stOn').checked }); toast.success('اتحفظت الإعدادات ⚙️'); rerender(); };
}

/* ================= student ================= */
export async function mountStudentStore(el, opts = {}){
  const user = auth.getCurrentUser();
  const sid = user.id;
  const balance = points.pointsBalance(sid);
  const available = store.availablePoints(sid);
  const items = store.listItems(true);
  const mine = store.listOrders(sid);
  const cfg = store.getStoreConfig();
  el.innerHTML = `
    <div class="card sd-bal">
      <span style="font-size:30px">🎁</span>
      <div style="flex:1;min-width:160px"><div style="font-size:12.5px;opacity:.9">رصيدك المتاح للاستبدال</div><b class="num">${available}</b> <span style="font-size:13px">نقطة</span></div>
      <div style="text-align:center"><div style="font-size:11.5px;opacity:.9">إجمالي رصيدك</div><b class="num" style="font-size:22px">${balance}</b></div>
      ${available < balance ? `<span class="sd-badge">⏳ <b>${balance - available}</b> محجوزة في طلبات</span>` : ''}
    </div>
    ${cfg.enabled === false ? '<div class="card empty"><span class="ico">🔒</span>المتجر مقفول مؤقتاً من الإدارة.</div>' : ''}
    <div class="sd-sec">🎁 الهدايا المتاحة</div>
    ${items.length ? `<div class="sd-gifts">${items.map(i => {
      const can = available >= i.pointsCost && cfg.enabled !== false;
      return `<div class="card sd-gift"><div class="ico">${esc(i.icon || '🎁')}</div><b>${esc(i.title)}</b>
        <div class="sd-muted">${esc(i.desc || '')}</div>
        <div class="sd-cost"><b class="num">${i.pointsCost}</b> نقطة</div>
        <button class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-sm" data-buy="${esc(i.id)}" ${can ? '' : 'disabled'}>${can ? 'استبدل 🎉' : 'نقاطك مش كافية'}</button></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🎁</span>مفيش هدايا متاحة دلوقتي.</div>'}
    <div class="sd-sec">📦 طلباتي</div>
    ${mine.length ? `<div class="sd-list">${mine.map(o => {
      const [cls, label] = STATUS[o.status] || ['info', o.status];
      return `<div class="sd-row"><span style="font-size:20px">🎁</span><div class="sd-grow"><b>${esc(o.title)}</b>
        <div class="sd-muted"><span class="num">${o.points}</span> نقطة · <span class="num">${new Date(o.at).toLocaleDateString('ar-EG')}</span></div></div>
        <span class="chip ${cls}">${label}</span></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">📦</span>لسه معملتش طلب استبدال.</div>'}`;

  el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const item = repo.get('storeCatalog', b.dataset.buy);
    openModal({
      title: '🎁 تأكيد الاستبدال',
      bodyHtml: modalNote(`هتحجز <b class="num">${item.pointsCost}</b> نقطة لـ«${esc(item.title)}».<br>الخصم النهائي بيتم لما الإدارة تعتمد الطلب، ولو اترفض النقاط بترجع لك.`),
      submitLabel: 'أكّد الطلب 🎉',
      onSubmit: (d, close) => {
        store.createOrder(sid, item.id);
        close(true); toast.success('طلبك اتبعت للإدارة 🎁'); confetti(100);
        mountStudentStore(el, opts);
      }
    });
  });
}
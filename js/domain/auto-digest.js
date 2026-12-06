// Automation runner — operational jobs never run for an admin account.
import { register, unregister } from '../core/scheduler.js';
import { groupsInScope } from './assignments.js';
import { timeFor, isCancelled } from './schedule-overrides.js';
import { toMin } from './schedule.js';
import * as ops from './ops.js';
import * as notify from './notify.js';
import * as wa from './whatsapp.js';
import * as st from './settlements.js';
import { isGroupFrozen } from './admin-controls.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JOB = 'auto-digest';
const isStaff = u => ['assistant', 'teacher'].includes(u?.role);

export function digestSummary(user){
  const b = ops.briefing(user);
  const p = b.pending;
  const parts = ['حصص النهاردة: ' + b.today.length, 'محصّل اليوم: ' + b.collectedToday + ' ج', 'متأخرات: ' + b.arrears + ' ج'];
  const pend = [];
  if(p.attendance) pend.push(p.attendance + ' حضور');
  if(p.settle) pend.push(p.settle + ' تسوية');
  if(p.requests) pend.push(p.requests + ' تسجيل');
  if(p.disputes) pend.push(p.disputes + ' اعتراض');
  if(p.leaderPayments) pend.push(p.leaderPayments + ' بلاغ ليدر');
  if(p.barcode) pend.push(p.barcode + ' باركود');
  if(p.store) pend.push(p.store + ' استبدال');
  if(pend.length) parts.push('مستني: ' + pend.join(' · '));
  if(isStaff(user)){
    const board = st.dueBoard(user).filter(x => x.soon);
    if(board.length) parts.push('تسوية قربت: ' + board.map(x => x.center + ' (' + x.next + ')').join(' · '));
  }
  return parts.join(' — ');
}
export function runDigestNow(user){
  const doc = notify.pushOnce('digest-' + iso(new Date()) + '-' + user.id, { targetUserId: user.id, title: '📊 بريفينج اليوم', message: digestSummary(user), type: 'info', meta: { event: 'digest:daily', section: 'ops', url: 'pages/assistant.html#ops' } });
  if(doc) ops.logAutoRun('digest', { targets: 1, text: 'بريفينج يومي تلقائي' });
  return doc;
}
function liveGroups(user){ return groupsInScope(user).filter(g => !isGroupFrozen(g.id)); }
function sessionReminders(user){
  const rules = ops.getAutoRules().sessionReminder;
  if(!rules.enabled) return 0;
  const now = new Date(), date = iso(now), nowMin = now.getHours() * 60 + now.getMinutes();
  let n = 0;
  for(const g of liveGroups(user)){
    const t = timeFor(g, date);
    if(!t || isCancelled(date, g.id)) continue;
    const diff = toMin(t) - nowMin;
    if(diff <= 0 || diff > rules.minutesBefore) continue;
    for(const sid of (g.studentIds || [])){
      const d = notify.pushOnce('sess-' + g.id + '-' + date + '-' + sid, { targetUserId: sid, title: '⏰ حصتك قربت!', message: g.name + ' النهاردة ' + t + ' — يلا جهّز نفسك 🎒', type: 'warning', meta: { event: 'session:reminder', refId: g.id, section: 'home' } });
      if(d) n++;
    }
  }
  if(n) ops.logAutoRun('sessionReminder', { targets: n, text: 'تذكير قبل الحصص — ' + n });
  return n;
}
function paymentReminders(user){
  const rules = ops.getAutoRules().paymentReminder;
  if(!rules.enabled || new Date().getDate() !== Number(rules.day)) return 0;
  let queued = 0;
  try { queued = wa.autoQueueOverdue(liveGroups(user)); } catch {}
  if(queued){
    ops.logAutoRun('paymentReminder', { targets: queued, text: 'تذكير دفعات — ' + queued });
    notify.pushOnce('payrem-' + iso(new Date()).slice(0, 7) + '-' + user.id, { targetUserId: user.id, title: '📦 تذكير الدفعات اتجهّز', message: queued + ' رسالة في الطابور.', type: 'info', meta: { event: 'payment:reminder', section: 'ledger' } });
  }
  return queued;
}
export function runSettlementReminder(user, { force = false } = {}){
  if(!isStaff(user)) return 0;
  const cal = st.calendar();
  if(!force && cal.lastSettleRun === iso(new Date())) return 0;
  const board = st.dueBoard(user).filter(x => force ? x.days <= cal.remindDaysBefore : x.soon);
  if(!board.length) return 0;
  let n = 0;
  for(const b of board){
    const d = notify.pushOnce('settle-due-' + b.center + '-' + b.next + '-' + user.id, {
      targetUserId: user.id, title: '🤝 ميعاد تسوية ' + b.center,
      message: (b.days === 0 ? 'النهاردة' : b.days < 0 ? 'فات بـ' + Math.abs(b.days) + ' يوم' : 'بعد ' + b.days + ' يوم') + ' (' + b.next + ')' + (b.debt ? ' · دين ' + b.debt + ' ج' : ''),
      type: b.days <= 0 ? 'danger' : 'warning', priority: 'high',
      meta: { event: 'settlement:due', refId: b.center, section: 'settlement', url: 'pages/assistant.html#settlement' }
    });
    if(d) n++;
  }
  if(n){ ops.logAutoRun('settlementReminder', { targets: n, text: 'تذكير تسوية — ' + n }); st.markRun('settle'); }
  return n;
}
export function runFeeDemand(user, { force = false } = {}){
  if(!isStaff(user)) return 0;
  const cal = st.calendar();
  if(!cal.feeDemand && !force) return 0;
  if(!force){
    if(cal.lastDemandRun === iso(new Date())) return 0;
    if(cal.feeDemandDay && new Date().getDate() !== Number(cal.feeDemandDay)) return 0;
  }
  const rows = st.demandList(user).filter(r => !isGroupFrozen(r.group.id));
  if(!rows.length) return 0;
  let n = 0;
  try { n = st.sendDemand(rows, { channel: 'app' }); } catch(e){ console.info('[demand]', e?.message); return 0; }
  if(n){
    ops.logAutoRun('feeDemand', { targets: n, text: 'مطالبة تلقائية — ' + n });
    notify.pushOnce('demand-run-' + iso(new Date()) + '-' + user.id, { targetUserId: user.id, title: '💰 اتبعتت مطالبات', message: n + ' طالب وصلهم تذكير.', type: 'info', meta: { event: 'payment:reminder', section: 'calendar' } });
  }
  return n;
}
export function startAutoDigest(user){
  if(!user || !['admin', 'assistant', 'teacher'].includes(user.role)) return;
  register(JOB, () => {
    const rules = ops.getAutoRules();
    if(rules.digest.enabled && new Date().getHours() === Number(rules.digest.hour)) runDigestNow(user);
    if(!isStaff(user)) return;   // admin: digest only, never operational jobs
    sessionReminders(user);
    paymentReminders(user);
    runSettlementReminder(user);
    runFeeDemand(user);
  }, 60000, { skipHidden: true });
}
export function stopAutoDigest(){ unregister(JOB); }
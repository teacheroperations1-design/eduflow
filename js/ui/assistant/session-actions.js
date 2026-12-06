// Session actions — cancel / postpone / emergency. Writes the ledger square itself after
// ov.cancelSessions, so it works with ANY version of schedule-overrides / cycles.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { openMessageChooser } from '../components/people.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as ov from '../../domain/schedule-overrides.js';
import { dayAr, fmt12 } from '../../domain/schedule.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const tomorrow = () => iso(new Date(Date.now() + 86400000));
const dayOpts = [{ value: 'today', label: 'النهاردة' }, { value: 'tomorrow', label: 'بكرة' }, { value: 'pick', label: '📅 حدد تاريخ' }];
const resolveDate = (m, p) => m === 'today' ? today() : m === 'tomorrow' ? tomorrow() : p;
function notifyGroup(g, text, title){ openMessageChooser(null, { groupId: g.id, target: 'group', title, text: 'أهلاً بطلاب مجموعة ' + g.name + ' 👋\n' + text }); }

/** Belt-and-braces: make sure the dated square exists in the right cycle. */
async function ensureSquare(gid, date, state, reason, note){
  try {
    const c = await import('../../domain/cycles.js');
    if(typeof c.stampDate === 'function') return c.stampDate(gid, date, state, reason || '', note || '');
    if(typeof c.markSessionByDate === 'function') return c.markSessionByDate(gid, date, state, reason || '', note || '');
  } catch(e){ console.info('[ensureSquare]', e?.message); }
  return null;
}
async function dropSquare(gid, date){
  try {
    const c = await import('../../domain/cycles.js');
    if(typeof c.unstampDate === 'function') return c.unstampDate(gid, date);
    const doc = repo.get('cycles', gid);
    for(const k of Object.keys(doc?.months || {})){
      const i = (doc.months[k].events || []).findIndex(e => e.d === date);
      if(i >= 0) return c.removeSquareAt(gid, k, i);
    }
  } catch(e){ console.info('[dropSquare]', e?.message); }
  return null;
}
async function writeCancel(date, gid, reason, detail){
  try { await ov.cancelSessions(date, [gid], reason, { [gid]: detail }); }
  catch {
    const cs = repo.get('cancelledSessions', 'cs_' + date) || { id: 'cs_' + date, date, groups: [], reason: '', details: {}, at: Date.now() };
    const details = { ...(cs.details || {}), [gid]: { reason, ...detail } };
    repo.set('cancelledSessions', cs.id, { ...cs, groups: [...new Set([...(cs.groups || []), gid])], reason: reason || cs.reason, details, at: Date.now() });
    EventBus.publish('schedule:changed', { date });
  }
  return ensureSquare(gid, date, detail.kind === 'postponed' ? 'postponed' : 'cancelled', reason, detail.toDate ? detail.toDate + (detail.toTime ? ' ' + detail.toTime : '') : '');
}
export function openCancelSessionsModal({ date, gid, onDone } = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!groups.length){ toast.warning('مفيش مجموعات في نطاقك'); return; }
  const mode = date ? 'pick' : 'today';
  let pre = null;
  try { pre = gid ? ov.dayStatus(date || today(), gid) : null; } catch {}
  openModal({
    title: '🚫 إلغاء / تأجيل حصة', wide: true, submitLabel: 'نفّذ',
    bodyHtml: selectField('اليوم', 'when', dayOpts, mode) +
      `<div id="saPick" ${mode === 'pick' ? '' : 'hidden'}>${textField('التاريخ', 'date', 'date', date || today(), true)}</div>` +
      selectField('المجموعة', 'gid', groups.map(g => ({ value: g.id, label: g.name + ' · ' + (g.center || '') })), gid || groups[0].id) +
      selectField('الإجراء', 'action', [{ value: 'cancel', label: '🚫 إلغاء في اليوم ده بس' }, { value: 'postpone', label: '📅 تأجيل لموعد تاني' }], 'cancel') +
      `<div id="saPost" hidden><div class="rg-two">${textField('تاريخ التأجيل', 'pdate', 'date', tomorrow(), true)}${textField('ساعة التأجيل', 'ptime', 'time', '16:00', true)}</div></div>` +
      textField('السبب', 'reason', 'text', pre?.reason || '', true) +
      modalNote('الإلغاء بيعلّم <b>مربع نفس التاريخ أحمر في دفتر التحصيل ويزوّد مربع</b>، وبيظهر «اتلغت» في حصص اليوم وفي إحصائيات المجموعة. الجدول الأسبوعي مش بيتغيّر.'),
    onOpen: R => {
      const when = R.querySelector('#f_when'), act = R.querySelector('#f_action');
      const sync = () => { R.querySelector('#saPick').hidden = when.value !== 'pick'; R.querySelector('#saPost').hidden = act.value !== 'postpone'; };
      when.onchange = sync; act.onchange = sync; sync();
    },
    onSubmit: async (d, close, R) => {
      if(!validateRequired(R)) return;
      const btn = R.querySelector('.efx-foot [data-save]');
      if(btn){ btn.disabled = true; btn.textContent = 'بيسجّل…'; }
      try {
        const date2 = resolveDate(d.when, d.date);
        const g = repo.get('groups', d.gid);
        if(!g) throw new Error('المجموعة مش موجودة');
        if(d.action === 'postpone'){
          const sq = await writeCancel(date2, g.id, d.reason, { kind: 'postponed', reason: d.reason, toDate: d.pdate, toTime: d.ptime });
          ov.addExtraSession(d.pdate, g.id, d.ptime, d.reason || 'تأجيل من ' + date2, 'postponed');
          close(true);
          toast.success('اتأجلت لـ ' + d.pdate + ' 📅 ومربع ' + date2 + ' برتقالي' + (sq?.key ? ' في ' + sq.key : ''));
          notifyGroup(g, 'حصة يوم ' + date2 + ' اتأجلت لـ ' + d.pdate + ' الساعة ' + fmt12(d.ptime) + (d.reason ? ' — ' + d.reason : ''), '📅 الحصة اتأجلت');
        } else {
          const sq = await writeCancel(date2, g.id, d.reason, { kind: 'cancelled', reason: d.reason });
          close(true);
          toast.success('اتلغت ' + date2 + ' 🚫 المربع أحمر' + (sq?.key ? ' في ' + sq.key : '') + ' والنصاب زاد');
          notifyGroup(g, 'حصة يوم ' + date2 + ' اتلغت' + (d.reason ? ' — ' + d.reason : '') + '. هتتعوض في ميعاد تاني.', '🚫 حصة اتلغت');
        }
        onDone?.();
      } catch(e){
        if(btn){ btn.disabled = false; btn.textContent = 'نفّذ'; }
        throw e;
      }
    }
  });
}
export function openEmergencySessionModal({ onDone } = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!groups.length){ toast.warning('مفيش مجموعات في نطاقك'); return; }
  openModal({
    title: '🚨 حصة طوارئ / إضافية', wide: true, submitLabel: '➕ ضيف الحصة',
    bodyHtml: modalNote('حصة مؤقتة مش في الجدول الأسبوعي. لما وقتها يعدي هتظهر في تسوية الحصص وتتحسب في الدفتر.') +
      selectField('المجموعة', 'gid', groups.map(g => ({ value: g.id, label: g.name + ' · ' + (g.center || '') })), groups[0].id) +
      `<div class="rg-two">${textField('التاريخ', 'date', 'date', today(), true)}${textField('الساعة', 'time', 'time', '16:00', true)}</div>` +
      selectField('النوع', 'kind', [{ value: 'emergency', label: '🚨 طوارئ' }, { value: 'makeup', label: '🔵 تعويضية' }], 'emergency') +
      textField('السبب / ملاحظة', 'reason', 'text', '', true),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const g = repo.get('groups', d.gid);
      ov.addExtraSession(d.date, g.id, d.time, d.reason, d.kind);
      close(true); toast.success('اتضافت حصة ' + d.date + ' ' + fmt12(d.time) + ' ✅');
      notifyGroup(g, 'حصة ' + (d.kind === 'emergency' ? 'طوارئ' : 'تعويضية') + ' يوم ' + d.date + ' الساعة ' + fmt12(d.time) + (d.reason ? ' — ' + d.reason : ''), '🚨 حصة إضافية');
      onDone?.();
    }
  });
}
export function openPostponeModal(gid, date, { onDone } = {}){
  const g = repo.get('groups', gid);
  openModal({
    title: '📅 تأجيل حصة ' + date, submitLabel: 'أجّل',
    bodyHtml: modalNote('مربع ' + date + ' هيبقى برتقالي «اتأجلت» والموعد الجديد هيدخل كحصة إضافية.') +
      `<div class="rg-two">${textField('التاريخ الجديد', 'pdate', 'date', tomorrow(), true)}${textField('الساعة', 'ptime', 'time', '16:00', true)}</div>` +
      textField('السبب', 'reason', 'text', ''),
    onSubmit: async (d, close, R) => {
      if(!validateRequired(R)) return;
      await writeCancel(date, gid, d.reason, { kind: 'postponed', reason: d.reason, toDate: d.pdate, toTime: d.ptime });
      ov.addExtraSession(d.pdate, gid, d.ptime, d.reason || 'تأجيل من ' + date, 'postponed');
      close(true); toast.success('اتأجلت 📅');
      notifyGroup(g, 'حصة يوم ' + date + ' اتأجلت لـ ' + d.pdate + ' الساعة ' + fmt12(d.ptime), '📅 الحصة اتأجلت');
      onDone?.();
    }
  });
}
/** Undo from anywhere — removes the day flag AND the square, restoring the quota. */
export async function undoCancel(gid, date){
  try { await ov.uncancelSessions(date, [gid]); }
  catch {
    const cs = repo.get('cancelledSessions', 'cs_' + date);
    if(cs){
      const left = (cs.groups || []).filter(id => id !== gid);
      const details = { ...(cs.details || {}) }; delete details[gid];
      if(left.length) repo.set('cancelledSessions', cs.id, { ...cs, groups: left, details });
      else repo.remove('cancelledSessions', cs.id);
      EventBus.publish('schedule:changed', { date });
    }
  }
  await dropSquare(gid, date);
  return true;
}
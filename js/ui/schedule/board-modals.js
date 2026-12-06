// Board modals — group editor (with prefill), move slot, emergency cancel, cancel-by-date,
// day details, today sessions, print & download. All paths are ../../ from js/ui/schedule/.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as groups from '../../domain/groups.js';
import { DAYS, dayAr, fmt12, schedulesOf, durationOf } from '../../domain/schedule.js';
import * as ov from '../../domain/schedule-overrides.js';
import { groupsInScope } from '../../domain/assignments.js';
import { openGroupEditor } from '../groups/groups-hub.js';

const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dayOpts = DAYS.map(d => ({ value: d.en, label: d.ar }));

export function openGroupModal(gid, { onDone, prefill } = {}){ openGroupEditor({ id: gid || undefined, onDone, prefill }); }

export function openMoveModal(gid, si = 0, { onDone } = {}){
  const g = groups.getGroup(gid);
  if(!g) throw new Error('المجموعة مش موجودة');
  const slot = schedulesOf(g)[si] || { day: 'Saturday', time: '16:00' };
  openModal({
    title: '🔀 نقل موعد — ' + g.name,
    bodyHtml: modalNote('نقل دائم بيغيّر جدول المجموعة كل أسبوع. لو عايز تغيير ليوم واحد بس، علّم «لهذا اليوم فقط».') +
      selectField('اليوم الجديد', 'day', dayOpts, slot.day) +
      textField('الساعة الجديدة', 'time', 'time', slot.time, true) +
      `<div class="efx-field efx-check"><label for="f_once">لهذا اليوم فقط (استثناء)</label><input id="f_once" type="checkbox"></div>` +
      textField('التاريخ (لو استثناء)', 'date', 'date', today()),
    submitLabel: 'نقل الموعد',
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      if(R.querySelector('#f_once').checked){
        ov.setTime(d.date, gid, d.time);
        toast.success('استثناء ليوم ' + d.date + ' ✅');
      } else {
        groups.moveSlot(gid, si, d.day, d.time);
        toast.success('اتنقل الموعد ✅');
      }
      close(true); onDone?.();
    }
  });
}
export function openEmergencyModal({ onDone } = {}){
  const list = groupsInScope(auth.getCurrentUser());
  if(!list.length){ toast.warning('مفيش مجموعات في نطاقك'); return; }
  openModal({
    title: '🚨 طوارئ — إلغاء حصص يوم',
    bodyHtml: modalNote('هيتم إلغاء كل حصص اليوم المحدد لمجموعاتك (' + list.length + ') والطلاب هيتبلّغوا فوراً.') +
      textField('التاريخ', 'date', 'date', today(), true) +
      textField('سبب الطوارئ', 'reason', 'text', 'ظرف طارئ — السنتر مقفول', true),
    submitLabel: 'إلغاء الكل 🚨',
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      ov.cancelSessions(d.date, list.map(g => g.id), d.reason);
      close(true); toast.warning('اتلغت حصص ' + d.date); onDone?.();
    }
  });
}
export function openCancelSessionsByDate({ date, onDone } = {}){
  const d0 = date || today();
  const list = groupsInScope(auth.getCurrentUser());
  const render = R => {
    const cur = ov.listCancelled(R.querySelector('#f_date').value) || { groups: [] };
    const box = R.querySelector('#csList');
    if(box) box.innerHTML = list.length ? list.map(g => `<label class="hub-pickrow"><input type="checkbox" value="${esc(g.id)}" ${cur.groups.includes(g.id) ? 'checked' : ''}><span>${esc(g.name)}</span></label>`).join('') : '<div class="hub-muted">مفيش مجموعات</div>';
    const curBox = R.querySelector('#csCur');
    if(curBox) curBox.innerHTML = cur.groups.length ? 'ملغي: <b class="num">' + cur.groups.length + '</b> <button class="btn btn-success btn-sm" type="button" data-restore>رجوع الكل ↩️</button>' : 'مفيش إلغاء في اليوم ده';
    R.querySelector('[data-restore]')?.addEventListener('click', () => {
      ov.uncancelSessions(R.querySelector('#f_date').value, cur.groups);
      toast.success('رجعت الحصص'); render(R); onDone?.();
    });
  };
  openModal({
    title: '🚫 إلغاء حصص بالتاريخ', wide: true,
    bodyHtml: textField('التاريخ', 'date', 'date', d0, true) + textField('السبب', 'reason', 'text', '') +
      `<div class="hub-meta" id="csCur"></div><div class="hub-pick" id="csList"></div>`,
    submitLabel: 'إلغاء المحدد 🚫',
    onOpen: R => { render(R); R.querySelector('#f_date').onchange = () => render(R); },
    onSubmit: (d, close, R) => {
      const ids = [...R.querySelectorAll('#csList input:checked')].map(i => i.value);
      if(!ids.length) throw new Error('اختار مجموعة واحدة على الأقل');
      ov.cancelSessions(d.date, ids, d.reason);
      close(true); toast.warning('اتلغت ' + ids.length + ' مجموعة'); onDone?.();
    }
  });
}
export function showDayDetails(date, { onDone } = {}){
  const d = date || today();
  const list = groupsInScope(auth.getCurrentUser());
  const render = R => {
    const rows = list.map(g => ({ g, time: ov.timeFor(g, d), cancelled: ov.isCancelled(d, g.id) })).filter(r => r.time || r.cancelled);
    const box = R.querySelector('#ddList');
    if(!box) return;
    box.innerHTML = rows.length ? rows.map(r => `<div class="bd-dayrow ${r.cancelled ? 'is-cancelled' : ''}">
      <div><b>${esc(r.g.name)}</b><div class="hub-muted num">${r.cancelled ? 'ملغية 🚫' : fmt12(r.time)}</div></div>
      <div class="hub-row-actions">${r.cancelled
        ? `<button class="btn btn-success btn-sm" data-restore="${esc(r.g.id)}">رجوع ↩️</button>`
        : `<button class="btn btn-ghost btn-sm" data-move="${esc(r.g.id)}">🔀 نقل</button><button class="btn btn-danger btn-sm" data-cancel="${esc(r.g.id)}">🚫 إلغاء</button>`}</div></div>`).join('')
      : '<div class="empty"><span class="ico">🌙</span>مفيش حصص في اليوم ده</div>';
    const shut = () => R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
    box.querySelectorAll('[data-move]').forEach(b => b.onclick = () => { shut(); openMoveModal(b.dataset.move, 0, { onDone }); });
    box.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => {
      openModal({ title: 'إلغاء حصة ' + d, bodyHtml: textField('السبب', 'reason', 'text', '', true), submitLabel: 'إلغاء 🚫',
        onSubmit: (dd, close) => { if(!dd.reason) throw new Error('اكتب السبب'); ov.cancelSessions(d, [b.dataset.cancel], dd.reason); close(true); toast.warning('اتلغت'); onDone?.(); render(R); } });
    });
    box.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => { ov.uncancelSessions(d, [b.dataset.restore]); toast.success('رجعت ✅'); onDone?.(); render(R); });
  };
  openModal({ title: '📅 حصص ' + d + ' (' + dayAr(ov.weekdayOf(d)) + ')', wide: true, submitLabel: false, bodyHtml: '<div id="ddList"></div>', onOpen: render });
}
export function openTodaySessionsModal({ onDone } = {}){ showDayDetails(today(), { onDone }); }

function boardHTML(){
  const list = groupsInScope(auth.getCurrentUser());
  const head = DAYS.map(d => `<th>${d.ar}</th>`).join('');
  const body = list.map(g => `<tr><td class="g">${esc(g.name)}<small>${esc(g.center || '')}</small></td>${DAYS.map(d => `<td>${schedulesOf(g).filter(s => s.day === d.en).map(s => `<span class="slot">${fmt12(s.time)}</span>`).join('')}</td>`).join('')}</tr>`).join('');
  const brand = window.EduFlow?.brand || {};
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>جدول ${esc(brand.name || 'EduFlow')}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Cairo,Tahoma,sans-serif;background:#0a0e27;color:#f1f5f9;padding:24px}
h1{font-size:22px;margin-bottom:4px}.sub{color:#94a3b8;font-size:12px;margin-bottom:16px}
table{width:100%;border-collapse:collapse;background:#131838;border-radius:12px;overflow:hidden}
th{background:#4f46e5;color:#fff;padding:11px;font-size:12.5px}
td{border:1px solid rgba(148,163,184,.15);padding:9px;text-align:center;font-size:12.5px}
td.g{text-align:right;font-weight:800;min-width:170px}td.g small{display:block;color:#94a3b8;font-weight:600;font-size:10.5px}
.slot{display:inline-block;background:linear-gradient(135deg,#6366f1,#a78bfa);color:#fff;border-radius:8px;padding:3px 9px;margin:2px;font-size:11.5px;font-weight:700}
@media print{body{background:#fff;color:#000}th{background:#4f46e5!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}td{border-color:#ccc}td.g small{color:#555}.slot{background:#6366f1!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@page{margin:12mm}</style></head><body>
<h1>📅 جدول ${esc(brand.name || 'EduFlow')} الأسبوعي</h1>
<div class="sub">${esc(brand.company || 'Habbash Group')} · ${list.length} مجموعة · طُبع ${new Date().toLocaleDateString('ar-EG')}</div>
<table><thead><tr><th>المجموعة</th>${head}</tr></thead><tbody>${body || '<tr><td colspan="8">مفيش مجموعات</td></tr>'}</tbody></table>
<script>window.onload=()=>setTimeout(()=>window.print(),350)<\/script></body></html>`;
}
export function printBoard(){
  const w = window.open('', '_blank', 'width=1050,height=720');
  if(!w){ toast.error('المتصفح منع نافذة الطباعة — اسمح بالنوافذ المنبثقة'); return; }
  w.document.write(boardHTML()); w.document.close(); w.focus();
}
export function downloadBoard(){
  const url = URL.createObjectURL(new Blob([boardHTML()], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'eduflow-weekly-board.html'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast.success('اتنزّل الجدول ⬇️');
}
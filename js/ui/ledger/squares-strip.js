// Squares strip — every square (taken / cancelled / madeup / upcoming) shows its date inside.
import { repo } from '../../core/repo.js';
import * as cycles from '../../domain/cycles.js';
import { esc } from '../components/modal.js';
import { openSquaresEditor } from './ledger-modals.js';

const dLabel = ds => { if(!ds) return ''; const p = ds.split('-'); return p[2] + '/' + p[1]; };
export function squaresHTML(view, { attDates = null } = {}){
  return `<div class="sq-strip">${view.cells.map(c => {
    const lbl = `<small class="sq-d num">${dLabel(c.date)}</small>`;
    if(c.state === 'empty') return `<i class="sq sq-empty" style="--i:${c.i}" title="حصة جاية ${esc(c.date)}">${lbl}</i>`;
    if(c.state === 'cancelled') return `<i class="sq sq-cancel" style="--i:${c.i}" title="اتلغت ${esc(c.date)}${c.reason ? ' — ' + esc(c.reason) : ''}">${lbl}</i>`;
    if(c.state === 'madeup') return `<i class="sq sq-madeup" style="--i:${c.i}" title="تعويضية ${esc(c.date)}${c.note ? ' — ' + esc(c.note) : ''}">${lbl}</i>`;
    const pending = attDates && c.date && !attDates.has(c.date);
    return `<i class="sq sq-held${c.extra ? ' sq-extra' : ''}${pending ? ' sq-pending' : ''}" style="--i:${c.i}" title="اتأخذت ${esc(c.date || 'بدون تاريخ')}">${lbl}</i>`;
  }).join('')}</div>`;
}
export function mountSquaresStrip(el, gid, key, { onChange } = {}){
  if(!el) return;
  const view = cycles.squaresView(gid, key);
  const attDates = new Set(repo.query('attendance', a => a.groupId === gid).map(a => a.date));
  el.innerHTML = `<div class="sq-head">${squaresHTML(view, { attDates })}
    <div class="sq-legend"><span><i class="sq sq-held"></i>اتأخذت</span><span><i class="sq sq-madeup"></i>تعويضية</span><span><i class="sq sq-cancel"></i>اتلغت</span><span><i class="sq sq-empty"></i>جاية</span><span><i class="sq sq-held sq-pending"></i>مستنية تسوية</span></div></div>
    <div class="sq-actions"><button class="btn btn-primary btn-sm" data-edit-squares>✏️ تعديل المربعات</button>
      <span class="sq-count"><b class="num">${view.done}</b> من <b class="num">${view.required}</b> · ${view.complete ? '<span class="chip ok">الدورة خلصت ✅</span>' : 'فاضل <b class="num">' + view.remaining + '</b>'}</span></div>`;
  el.querySelector('[data-edit-squares]').onclick = () => openSquaresEditor(gid, key, { onDone: onChange });
}
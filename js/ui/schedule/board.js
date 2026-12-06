// Weekly grid — ALL hours visible with zero inner scrolling (rows auto-shrink to fit the viewport).
// Compact chrome by default + collapsible filters/legend so the grid gets maximum height.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { register, unregister } from '../../core/scheduler.js';
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as groups from '../../domain/groups.js';
import { DAYS, dayAr, fmt12, schedulesOf, durationOf, toMin, hm, groupColor, applySwap, todayEn } from '../../domain/schedule.js';
import { notifyScheduleChange } from '../components/people.js';
import { openGroupModal, openMoveModal, openEmergencyModal, openCancelSessionsByDate, showDayDetails, openTodaySessionsModal, printBoard, downloadBoard } from './board-modals.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const START = 8 * 60, END = 22 * 60, JOB = 'tg-now';
const state = { f: emptyFilters(), chrome: false, comfy: false };
let SUPPRESS = 0, DRAG = null, ghost = null, hover = null;
const suppress = (ms = 900) => { SUPPRESS = Date.now() + ms; };
const blocked = () => Date.now() < SUPPRESS || !!DRAG || !!document.querySelector('.efx-backdrop');
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

function clearGhost(){
  if(ghost){ ghost.remove(); ghost = null; }
  if(hover){ hover.classList.remove('drop-on', 'drop-swap'); hover = null; }
  document.querySelectorAll('.tg-block.dragging').forEach(b => b.classList.remove('dragging'));
  document.body.classList.remove('tg-dragging');
}
function makeGhost(block){
  const el = document.createElement('div');
  el.className = 'tg-ghost';
  el.style.setProperty('--gc', block.style.getPropertyValue('--gc') || '#6366f1');
  el.innerHTML = block.innerHTML;
  const r = block.getBoundingClientRect();
  el.style.width = r.width + 'px'; el.style.height = r.height + 'px';
  document.body.appendChild(el);
  return el;
}
function targetAt(x, y, gid, si){
  const el = document.elementFromPoint(x, y);
  if(!el) return null;
  const b = el.closest?.('.tg-block');
  if(b && !(b.dataset.g === gid && +b.dataset.si === si)) return { kind: 'swap', el: b };
  const c = el.closest?.('.tg-cell');
  if(c) return { kind: 'move', el: c };
  const col = el.closest?.('.tg-col');
  if(col){
    const rowPx = parseFloat(getComputedStyle(col.closest('.tg-grid')).getPropertyValue('--row')) || 40;
    const idx = Math.max(0, Math.floor((y - col.getBoundingClientRect().top) / rowPx));
    const c2 = col.querySelectorAll('.tg-cell')[idx];
    if(c2) return { kind: 'move', el: c2 };
  }
  return null;
}
export async function mountBoard(el, opts = {}){
  unregister(JOB); clearGhost(); DRAG = null;
  const user = auth.getCurrentUser();
  const all = groups.listGroups(user);
  const list = filterGroups(all, state.f);
  const conflicts = new Set(); const byKey = {};
  for(const g of list) schedulesOf(g).forEach((s, si) => {
    const k = (g.center || '—') + '|' + s.day;
    (byKey[k] = byKey[k] || []).push({ g, si, start: toMin(s.time), end: toMin(s.time) + durationOf(g) });
  });
  for(const arr of Object.values(byKey)){
    arr.sort((a, b) => a.start - b.start);
    for(let i = 1; i < arr.length; i++) if(arr[i].start < arr[i - 1].end){ conflicts.add(arr[i].g.id + ':' + arr[i].si); conflicts.add(arr[i - 1].g.id + ':' + arr[i - 1].si); }
  }
  const hours = []; for(let m = START; m <= END; m += 60) hours.push(m);
  const rows = hours.length - 1;
  const td = todayEn();
  const teacherName = user.role === 'teacher' ? user.name : (user.role === 'assistant' ? repo.get('users', repo.get('users', user.id)?.teacherId)?.name : 'كل الأساتذة');

  el.innerHTML = `
    <div class="tg-head tg-slim"><div><h2>📅 الجدول الأسبوعي</h2><p class="tg-sub">جدول ${esc(teacherName || '')} · <span class="num">${list.length}</span> مجموعة${conflicts.size ? ' · <b style="color:var(--danger)">' + (conflicts.size / 2) + ' تعارض</b>' : ''}</p></div>
      <div class="hub-row-actions">
        <button class="btn btn-primary btn-sm" data-fs>⛶ ملء الشاشة</button>
        <button class="btn btn-ghost btn-sm" data-chrome>${state.chrome ? '🔼 إخفاء الفلاتر' : '🔽 الفلاتر'}</button>
        <button class="btn btn-ghost btn-sm" data-comfy>${state.comfy ? '🖥️ احتواء' : '↕️ أوسع'}</button>
        <button class="btn btn-ghost btn-sm" data-today>📅 اليوم</button>
        <button class="btn btn-ghost btn-sm" data-print>🖨️</button>
      </div></div>
    <div class="tg-chrome" ${state.chrome ? '' : 'hidden'}>
      ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…', groups: all })}
      <div class="tg-legend">${list.map(g => `<button class="tg-leg" data-leg="${esc(g.id)}" style="--gc:${groupColor(g.id)}"><i></i>${esc(g.name)}</button>`).join('')}</div>
      <div class="tg-tools"><button class="btn btn-ghost btn-sm" data-cancel-date>🚫 إلغاء بالتاريخ</button><button class="btn btn-danger btn-sm" data-emergency>🚨 طوارئ</button><button class="btn btn-ghost btn-sm" data-dl>⬇️ تنزيل</button><button class="btn btn-ghost btn-sm" data-log>🧾 السجل</button></div>
    </div>
    <div class="tg-wrap" id="tgWrap">
      <div class="tg-fsbar"><button class="btn btn-ghost btn-sm" data-fs-exit>✕ خروج</button></div>
      <div class="tg-grid" id="tgGrid" style="--rows:${rows}">
        <div class="tg-corner"></div>
        ${DAYS.map(d => `<button class="tg-day ${d.en === td ? 'today' : ''}" data-day="${d.en}">${d.ar}</button>`).join('')}
        <div class="tg-times">${hours.map((m, i) => `<span class="tg-time num" style="top:calc(${i} * var(--row))">${fmt12(hm(m))}</span>`).join('')}</div>
        ${DAYS.map(d => `<div class="tg-col ${d.en === td ? 'today' : ''}" data-day="${d.en}">
          ${hours.slice(0, -1).map((m, i) => `<div class="tg-cell" data-day="${d.en}" data-min="${m}" style="top:calc(${i} * var(--row));height:var(--row)"><span class="tg-plus">＋</span></div>`).join('')}
          ${d.en === td ? `<div class="tg-now" id="tgNow"><i></i><span class="num" id="tgNowLabel">--:--</span></div>` : ''}
          ${list.flatMap(g => schedulesOf(g).map((s, si) => ({ g, s, si }))).filter(x => x.s.day === d.en).map(({ g, s, si }) => {
            const st = Math.max(START, toMin(s.time));
            return `<div class="tg-block ${conflicts.has(g.id + ':' + si) ? 'bad' : ''}" data-g="${esc(g.id)}" data-si="${si}" style="--gc:${groupColor(g.id)};top:calc(${(st - START) / 60} * var(--row));height:calc(${durationOf(g) / 60} * var(--row) - 3px)">
              <b>${esc(g.name)}</b><span class="num">${fmt12(s.time)} – ${fmt12(hm(toMin(s.time) + durationOf(g)))}</span><small>${esc(g.center || '')}</small>
              <button class="tg-move" data-move="${esc(g.id)}" data-si="${si}">🔀</button></div>`;
          }).join('')}
        </div>`).join('')}
      </div>
    </div>
    <div class="tg-hint">💡 كل الساعات ظاهرة بدون تمرير · اسحب المجموعة لموعد جديد · اضغط خانة فاضية = مجموعة جديدة · 🔀 = نقل ليوم واحد.</div>`;

  const wrap = el.querySelector('#tgWrap');
  const grid = el.querySelector('#tgGrid');
  const fitRows = () => {
    if(!document.body.contains(grid)) return;
    const fs = document.fullscreenElement === wrap || wrap.classList.contains('tg-fs');
    let row;
    if(fs) row = Math.max(22, Math.floor((innerHeight - 46) / rows));
    else if(state.comfy) row = 58;
    else {
      const top = wrap.getBoundingClientRect().top;
      const avail = Math.max(220, innerHeight - top - 34);
      row = Math.max(18, Math.floor(avail / rows));
    }
    grid.style.setProperty('--row', row + 'px');
    grid.classList.toggle('is-compact', row < 42);
    grid.classList.toggle('is-tiny', row < 30);
    grid.classList.toggle('is-micro', row < 23);
  };
  requestAnimationFrame(fitRows);
  const onResize = () => fitRows();
  addEventListener('resize', onResize);
  const onFs = () => { wrap.classList.toggle('tg-fs', document.fullscreenElement === wrap); fitRows(); };
  document.addEventListener('fullscreenchange', onFs);
  const cleanup = () => { removeEventListener('resize', onResize); document.removeEventListener('fullscreenchange', onFs); unregister(JOB); clearGhost(); DRAG = null; };
  document.addEventListener('ef:section-change', cleanup, { once: true });
  addEventListener('pagehide', cleanup, { once: true });

  const nl = el.querySelector('#tgNow'), nlab = el.querySelector('#tgNowLabel');
  const tick = () => {
    if(!nl || !document.body.contains(nl)) return unregister(JOB);
    const d = new Date(); const m = d.getHours() * 60 + d.getMinutes();
    if(m < START || m > END){ nl.style.display = 'none'; return; }
    nl.style.display = ''; nl.style.top = `calc(${(m - START) / 60} * var(--row))`;
    if(nlab) nlab.textContent = fmt12(hm(m));
  };
  tick(); register(JOB, tick, 30000);

  const glow = (gid, onoff) => el.querySelectorAll(`.tg-block[data-g="${gid}"]`).forEach(b => b.classList.toggle('kin', onoff));
  el.querySelectorAll('.tg-block').forEach(b => {
    b.addEventListener('pointerenter', e => { if(e.pointerType === 'mouse' && !DRAG) glow(b.dataset.g, true); });
    b.addEventListener('pointerleave', () => glow(b.dataset.g, false));
  });
  el.querySelectorAll('[data-leg]').forEach(b => {
    b.addEventListener('pointerenter', () => glow(b.dataset.leg, true));
    b.addEventListener('pointerleave', () => glow(b.dataset.leg, false));
    b.addEventListener('click', () => { if(blocked()) return; openGroupModal(b.dataset.leg, { onDone: () => mountBoard(el, opts) }); });
  });
  bindFilterBar(el, state.f, () => mountBoard(el, opts));
  const rerender = () => mountBoard(el, opts);
  const on = (s, e, f) => { const n = el.querySelector(s); if(n) n.addEventListener(e, f); };
  on('[data-chrome]', 'click', () => { state.chrome = !state.chrome; rerender(); });
  on('[data-comfy]', 'click', () => { state.comfy = !state.comfy; rerender(); });
  on('[data-fs]', 'click', async () => {
    try { if(document.fullscreenElement) await document.exitFullscreen(); else if(wrap.requestFullscreen) await wrap.requestFullscreen(); else wrap.classList.add('tg-fs'); }
    catch { wrap.classList.toggle('tg-fs'); }
    fitRows();
  });
  on('[data-fs-exit]', 'click', async () => { try { if(document.fullscreenElement) await document.exitFullscreen(); } catch {} wrap.classList.remove('tg-fs'); fitRows(); });
  on('[data-today]', 'click', () => openTodaySessionsModal({ onDone: rerender }));
  on('[data-cancel-date]', 'click', () => openCancelSessionsByDate({ date: today(), onDone: rerender }));
  on('[data-emergency]', 'click', () => openEmergencyModal({ onDone: rerender }));
  on('[data-print]', 'click', printBoard);
  on('[data-dl]', 'click', downloadBoard);
  on('[data-log]', 'click', () => showDayDetails(today(), { onDone: rerender }));
  el.querySelectorAll('.tg-day').forEach(b => b.onclick = () => { if(blocked()) return; showDayDetails(today(), { onDone: rerender }); });
  el.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); if(blocked()) return; suppress(400); openMoveModal(b.dataset.move, +b.dataset.si, { onDone: rerender }); }));

  const commit = (src, tgt) => {
    try {
      if(tgt.kind === 'swap'){
        const gidB = tgt.el.dataset.g, siB = +tgt.el.dataset.si;
        if(gidB === src.gid && siB === src.si) return;
        applySwap(src.gid, src.si, gidB, siB);
        const A = repo.get('groups', src.gid), B = repo.get('groups', gidB);
        toast.success('اتبدّلت المواعيد 🔁'); rerender();
        notifyScheduleChange(A, 'المواعيد بقت: ' + schedulesOf(A).map(s => dayAr(s.day) + ' ' + fmt12(s.time)).join(' · '));
        if(gidB !== src.gid) setTimeout(() => notifyScheduleChange(B, 'المواعيد بقت: ' + schedulesOf(B).map(s => dayAr(s.day) + ' ' + fmt12(s.time)).join(' · ')), 900);
      } else {
        const day = tgt.el.dataset.day, time = hm(+tgt.el.dataset.min);
        const g = repo.get('groups', src.gid);
        const old = schedulesOf(g)[src.si];
        if(old && old.day === day && old.time === time) return;
        const saved = groups.moveSlot(src.gid, src.si, day, time);
        toast.success('اتنقل الموعد ✅'); rerender();
        notifyScheduleChange(saved, `الموعد اتنقل من ${dayAr(old.day)} ${fmt12(old.time)} إلى ${dayAr(day)} ${fmt12(time)}.`);
      }
    } catch(err){ toast.error(err.message); }
  };
  el.querySelectorAll('.tg-block').forEach(block => {
    block.addEventListener('pointerdown', e => {
      if(e.target.closest('[data-move]')) return;
      if(e.pointerType === 'mouse' && e.button !== 0) return;
      if(document.querySelector('.efx-backdrop')) return;
      const gid = block.dataset.g, si = +block.dataset.si;
      const sx = e.clientX, sy = e.clientY;
      let started = false, target = null;
      const begin = () => { if(started || DRAG) return; started = true; DRAG = { gid, si }; ghost = makeGhost(block); block.classList.add('dragging'); document.body.classList.add('tg-dragging'); glow(gid, true); if(e.pointerType === 'touch' && navigator.vibrate){ try { navigator.vibrate(12); } catch {} } };
      const hold = e.pointerType === 'touch' ? setTimeout(begin, 200) : null;
      const paint = (x, y) => {
        if(ghost){ ghost.style.left = (x - ghost.offsetWidth / 2) + 'px'; ghost.style.top = (y - 18) + 'px'; }
        const t = targetAt(x, y, gid, si);
        if(hover && (!t || t.el !== hover)) hover.classList.remove('drop-on', 'drop-swap');
        hover = t?.el || null;
        if(hover) hover.classList.add(t.kind === 'swap' ? 'drop-swap' : 'drop-on');
        target = t;
      };
      const move = ev => { if(ev.pointerId !== e.pointerId) return; if(!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6){ if(hold) clearTimeout(hold); begin(); } if(!started) return; ev.preventDefault(); paint(ev.clientX, ev.clientY); };
      const done = ev => {
        if(ev.pointerId !== e.pointerId) return;
        if(hold) clearTimeout(hold);
        off();
        const wasDrag = started, tgt = target;
        clearGhost(); DRAG = null; glow(gid, false);
        if(wasDrag){ suppress(900); if(tgt) commit({ gid, si }, tgt); }
        else if(ev.type === 'pointerup' && !blocked()){ suppress(350); openGroupModal(gid, { onDone: rerender }); }
        else suppress(300);
      };
      const off = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', done); removeEventListener('pointercancel', done); };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', done);
      addEventListener('pointercancel', done);
      try { block.setPointerCapture(e.pointerId); } catch {}
    });
    block.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); });
    block.addEventListener('dblclick', e => { e.stopPropagation(); e.preventDefault(); if(blocked()) return; suppress(400); openMoveModal(block.dataset.g, +block.dataset.si, { onDone: rerender }); });
    block.addEventListener('contextmenu', e => e.preventDefault());
  });
  el.querySelectorAll('.tg-cell').forEach(cell => {
    cell.addEventListener('click', e => { e.stopPropagation(); if(blocked()) return; suppress(350); openGroupModal(null, { onDone: rerender, prefill: { day: cell.dataset.day, time: hm(+cell.dataset.min) } }); });
  });
}
// Challenges game — lives, per-question timer, combo, daily reward, perfect bonus, leaderboard.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { register, unregister } from '../../core/scheduler.js';
import { groupsOfStudent } from '../../domain/assignments.js';
import * as challenges from '../../domain/challenges.js';
import * as notify from '../../domain/notify.js';

const JOB = 'ch-timer';
let live = null;
const dayOf = t => new Date(t || Date.now()).toISOString().slice(0, 10);

function tone(freq, dur = .14, type = 'triangle'){
  if(notify.getSettings(auth.getCurrentUser()?.id).sound === false) return;
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    tone.ctx = tone.ctx || new C();
    const ctx = tone.ctx;
    if(ctx.state === 'suspended') ctx.resume().catch(() => {});
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.07, ctx.currentTime + .01);
    g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + dur + .02);
  } catch {}
}
function stop(){ unregister(JOB); live = null; }

export async function mountChallenges(el, opts = {}){
  stop();
  document.addEventListener('ef:section-change', stop, { once: true });
  const user = auth.getCurrentUser();
  const gids = groupsOfStudent(user.id).map(g => g.id);
  const list = challenges.list(gids);
  const today = dayOf();
  const mine = repo.query('challengeAttempts', a => a.studentId === user.id);
  const totalPts = mine.reduce((s, a) => s + (a.awarded || 0), 0);

  el.innerHTML = `
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><span class="ico">🎮</span><div class="v num">${list.length}</div><div class="l">تحدي متاح</div></div>
      <div class="kpi"><span class="ico">🕹️</span><div class="v num">${mine.length}</div><div class="l">مرة لعبت</div></div>
      <div class="kpi"><span class="ico">✨</span><div class="v num">${totalPts}</div><div class="l">نقاط من التحديات</div></div>
      <div class="kpi"><span class="ico">🌟</span><div class="v num">${mine.filter(a => a.total > 0 && a.correct === a.total).length}</div><div class="l">علامة كاملة</div></div>
    </div>
    <div id="chStage"></div>
    <div class="sd-sec">🎮 التحديات</div>
    ${list.length ? `<div class="sd-chgrid">${list.map(c => {
      const played = mine.some(a => a.challengeId === c.id && dayOf(a.at) === today);
      const best = mine.filter(a => a.challengeId === c.id).reduce((m, a) => Math.max(m, a.score), 0);
      return `<div class="card sd-post"><div class="sd-line"><b>${esc(c.emoji || '🎯')} ${esc(c.title)}</b>${played ? '<span class="chip ok">لعبت النهاردة</span>' : '<span class="chip warn">متاح</span>'}</div>
        <div class="sd-chips"><span class="chip num">${(c.questions || []).length} سؤال</span><span class="chip num">⏱️ ${c.timePerQ}ث</span><span class="chip num">❤️ ${c.lives}</span><span class="chip ok num">+${c.reward}</span>${best ? `<span class="chip info num">أفضل ${best}</span>` : ''}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" data-play="${esc(c.id)}">${played ? 'العب تاني (بدون نقاط)' : 'ابدأ اللعب ←'}</button>
          <button class="btn btn-ghost btn-sm" data-board="${esc(c.id)}">🏆 الترتيب</button>
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🎮</span>مفيش تحديات لمجموعاتك لسه — الأستاذ بيجهّزها.</div>'}`;

  el.querySelectorAll('[data-play]').forEach(b => b.onclick = () => play(el, repo.get('challenges', b.dataset.play), user));
  el.querySelectorAll('[data-board]').forEach(b => b.onclick = () => {
    const rows = challenges.leaderboard(b.dataset.board);
    openModal({
      title: '🏆 ترتيب التحدي', submitLabel: false,
      bodyHtml: rows.length ? rows.slice(0, 20).map((r, i) => `<div class="sd-line"><span>${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${esc(r.student.name)}${r.student.id === user.id ? ' (أنت)' : ''}</span><span class="num">${r.attempt.score} · ${r.attempt.timeSec}ث</span></div>`).join('') : '<div class="empty"><span class="ico">🏆</span>محدش لعب لسه — كن الأول!</div>'
    });
  });
}

function play(root, ch, user){
  if(!ch) return;
  stop();
  const stage = root.querySelector('#chStage');
  stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
  live = { ch, i: 0, lives: ch.lives, correct: 0, combo: 0, best: 0, left: ch.timePerQ, time: 0, locked: false };

  const finish = win => {
    stop();
    const res = challenges.attempt(ch, user.id, { correct: live.correct, total: ch.questions.length, timeSec: live.time, combo: live.best });
    stage.innerHTML = `<div class="ch-stage"><div class="ch-result">
      <div class="big">${win ? '🏆' : '💥'}</div>
      <h3>${win ? 'خلّصت التحدي!' : 'خلصت اللايفز'}</h3>
      <div class="sd-chips" style="justify-content:center">
        <span class="chip ok num">${res.attempt.correct}/${res.attempt.total} صح</span>
        <span class="chip num">⏱️ ${res.attempt.timeSec}ث</span>
        <span class="chip warn num">🔥 كومبو ${res.attempt.combo}</span>
        <span class="chip info num">سكور ${res.attempt.score}</span>
        ${res.perfect ? '<span class="chip ok">🌟 علامة كاملة +5</span>' : ''}
      </div>
      <div class="sd-muted">${res.awarded ? 'كسبت <b class="num">' + res.awarded + '</b> نقطة ✨' : 'لعبت النهاردة قبل كده — النقاط مرة واحدة يومياً لكل تحدي.'}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
        <button class="btn btn-primary" data-again>🔁 العب تاني</button>
        <button class="btn btn-ghost" data-close>رجوع للتحديات</button>
      </div></div></div>`;
    if(res.awarded){ confetti(res.perfect ? 160 : 90); tone(1046, .2, 'sine'); setTimeout(() => tone(1318, .25, 'sine'), 130); }
    else tone(320, .25, 'sawtooth');
    stage.querySelector('[data-again]').onclick = () => play(root, ch, user);
    stage.querySelector('[data-close]').onclick = () => mountChallenges(root, {});
  };

  const paint = () => {
    const q = live.ch.questions[live.i];
    stage.innerHTML = `<div class="ch-stage">
      <div class="ch-top"><span class="ch-lives">${'❤️'.repeat(Math.max(0, live.lives))}${'🖤'.repeat(Math.max(0, live.ch.lives - live.lives))}</span>
        <span class="chip num">${live.i + 1}/${live.ch.questions.length}</span><span class="ch-time num">${live.left}</span></div>
      <div class="progress"><i style="width:${live.left * 100 / live.ch.timePerQ}%;background:${live.left <= 5 ? '#ef4444' : '#f59e0b'}"></i></div>
      <div class="ch-emoji">${esc(live.ch.emoji || '🎯')}</div>
      <div class="ch-q">${esc(q.text)}</div>
      <div class="ch-opts">${q.options.map((o, k) => `<button class="ch-opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>
      ${live.combo > 1 ? `<div class="ch-combo">🔥 كومبو ×${live.combo}</div>` : ''}
      <button class="btn btn-ghost btn-sm" data-quit style="margin-top:14px">انسحاب</button>
    </div>`;
    stage.querySelector('[data-quit]').onclick = () => { stop(); mountChallenges(root, {}); };
    stage.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if(live.locked) return;
      live.locked = true;
      unregister(JOB);
      const ok = Number(b.dataset.k) === Number(q.answer);
      b.classList.add(ok ? 'ok' : 'bad');
      stage.querySelectorAll('[data-k]').forEach(x => x.disabled = true);
      stage.querySelector(`[data-k="${q.answer}"]`)?.classList.add('ok');
      if(ok){ live.correct++; live.combo++; live.best = Math.max(live.best, live.combo); tone(880 + live.combo * 60, .12); }
      else { live.lives--; live.combo = 0; tone(200, .22, 'sawtooth'); }
      setTimeout(next, 750);
    });
    startTimer();
  };
  const next = () => {
    if(live.lives <= 0) return finish(false);
    if(live.i + 1 >= live.ch.questions.length) return finish(true);
    live.i++; live.left = live.ch.timePerQ; live.locked = false; paint();
  };
  const startTimer = () => {
    unregister(JOB);
    register(JOB, () => {
      if(!live) return unregister(JOB);
      live.left--; live.time++;
      const t = stage.querySelector('.ch-time'), bar = stage.querySelector('.progress i');
      if(t) t.textContent = live.left;
      if(bar){ bar.style.width = (live.left * 100 / live.ch.timePerQ) + '%'; if(live.left <= 5) bar.style.background = '#ef4444'; }
      if(live.left <= 3 && live.left > 0) tone(660, .06, 'square');
      if(live.left <= 0){ unregister(JOB); live.lives--; live.combo = 0; tone(200, .2, 'sawtooth'); next(); }
    }, 1000);
  };
  paint();
  toast.info('يلا بينا 🎮 عندك ' + ch.lives + ' لايفز');
}
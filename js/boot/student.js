// Student boot — thin wrapper: auth → shell. The shell owns navigation and passes the user down.
import { bootPage, safeMount } from './common-page.js';
import { auth } from '../core/auth.js';

window._pageReady = true;
(function shell(){
  const el = document.getElementById('sectionRoot');
  if(el && !el.children.length) el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>';
})();
main();
async function main(){
  const ctx = await bootPage({ roles: ['student'] });
  if(!ctx) return;
  const el = document.getElementById('sectionRoot');
  const title = document.getElementById('pageTitle');
  if(title) title.textContent = '🎓 داشبوردي';
  try {
    const m = await import('../ui/portal/student-shell.js');
    await safeMount('داشبورد الطالب', m.mountStudentShell, el, { user: ctx.user });
  } catch(err){
    await safeMount('داشبورد الطالب', () => { throw err; }, el, {});
  }
}
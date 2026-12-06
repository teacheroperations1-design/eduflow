// Exam taker boot — student only, exam id from ?exam=
import { bootPage } from './common-page.js';
import { mountExamTaker } from '../ui/exam/exam-taker.js';

main();
async function main(){
  const ctx = await bootPage({ roles: ['student'] });
  if(!ctx) return;
  const examId = new URLSearchParams(location.search).get('exam') || '';
  await mountExamTaker(document.getElementById('examRoot'), { examId, user: ctx.user });
}
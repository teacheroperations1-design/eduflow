// Print QR boot — admin/assistant.
import { bootPage } from './common-page.js';
import { mountPrintEngine } from '../ui/print/print-engine.js';

main();
async function main(){
  const ctx = await bootPage({ roles: ['admin', 'assistant'] });
  if(!ctx) return;
  await mountPrintEngine(document.getElementById('sectionRoot'), {});
}
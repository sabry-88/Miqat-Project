// WHAT THIS PROVES: Click proof that a refused task save leaves the form open with an error, not a success toast.
// HOW TO RUN: node tools/click5.js before|after
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Probe: what a user sees when the server refuses a task save. Observes every
// toast as it appears, then reports the URL the form left them on.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click5-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const tag=process.argv[2]||'run';
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const fd=fs.openSync(path.join(SCRATCH,'log'),'a');
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:['ignore',fd,fd]});
 let healthy=false;
 for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){healthy=true;break;}}catch(_){} await sleep(300);}
 if(!healthy){console.log('FAIL no health on '+PORT);srv.kill('SIGKILL');process.exit(1);}
 let db=new DatabaseSync(DB);
 const reopen=()=>{try{db.close();}catch(e){} db=new DatabaseSync(DB); return db;};
 const login=async(phone)=>{const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:PW})});const j=await r.json();return j.token||(j.data&&j.data.token);};
 const accTok=await login('01156379993');
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mkPage=async(tok)=>{const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},tok); return p;};

 // one real task, so the edit-refused case has a row to aim at
 const seedTitle='مهمة موجودة '+Date.now();
 const mk=await fetch(BASE+'/api/accounts/tasks',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+accTok},body:JSON.stringify({title:seedTitle})}).then(r=>r.json());
 const seedId=mk&&mk.data&&mk.data.id;
 const before=(()=>{const c=reopen();return c.prepare('SELECT title,priority FROM tasks WHERE id=?').get(seedId);})();

 const result={tag,port:PORT,seedId,before,createRefused:null,editRefused:null};

 // --- create refused
 {
  const p=await mkPage(accTok);
  await p.setRequestInterception(true);
  p.on('request',(req)=>{ if(req.method()==='POST'&&req.url().endsWith('/api/accounts/tasks')) req.respond({status:500,contentType:'application/json',body:JSON.stringify({success:false,error:'TEST_REFUSED'})}); else req.continue(); });
  await p.evaluateOnNewDocument(()=>{window.__toasts=[];const orig=window.setTimeout;document.addEventListener('DOMContentLoaded',()=>{const obs=new MutationObserver(()=>{document.querySelectorAll('[class*="toast"],[role="status"],[role="alert"]').forEach(n=>{const t=(n.innerText||'').trim();if(t&&window.__toasts[window.__toasts.length-1]!==t)window.__toasts.push(t);});});obs.observe(document.body,{childList:true,subtree:true,characterData:true});});});
  await p.goto(BASE+'/accounts-task-form.html',{waitUntil:'domcontentloaded'}); await sleep(2000);
  const t='مهمة مرفوضة '+Date.now();
  await p.evaluate((x)=>{const el=document.getElementById('tsk-f-title'); el.value=x; el.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('tsk-form-save-btn').click();},t);
  await sleep(2500);
  const toasts=await p.evaluate(()=>window.__toasts||[]).catch(()=>[]);
  const url=p.url();
  const stillOnForm=url.includes('accounts-task-form.html');
  const formTitleValue=await p.evaluate(()=>{const el=document.getElementById('tsk-f-title');return el?el.value:null;}).catch(()=>null);
  const rows=reopen().prepare('SELECT count(*) c FROM tasks WHERE title=?').get(t).c;
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click5-refused-'+tag+'.png'});
  result.createRefused={toasts,url,stillOnForm,formTitleValue,dbRows:rows};
 }
 // --- edit refused
 if(seedId){
  const p=await mkPage(accTok);
  await p.setRequestInterception(true);
  p.on('request',(req)=>{ if(req.method()==='PATCH'&&/\/api\/accounts\/tasks\/[^/]+$/.test(req.url())) req.respond({status:500,contentType:'application/json',body:JSON.stringify({success:false,error:'TEST_REFUSED'})}); else req.continue(); });
  await p.evaluateOnNewDocument(()=>{window.__toasts=[];document.addEventListener('DOMContentLoaded',()=>{const obs=new MutationObserver(()=>{document.querySelectorAll('[class*="toast"],[role="status"],[role="alert"]').forEach(n=>{const t=(n.innerText||'').trim();if(t&&window.__toasts[window.__toasts.length-1]!==t)window.__toasts.push(t);});});obs.observe(document.body,{childList:true,subtree:true,characterData:true});});});
  await p.goto(BASE+'/accounts-task-form.html?id='+encodeURIComponent(seedId),{waitUntil:'domcontentloaded'}); await sleep(2000);
  const newTitle='عنوان مرفوض '+Date.now();
  await p.evaluate((x)=>{const el=document.getElementById('tsk-f-title'); el.value=x; el.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('tsk-form-save-btn').click();},newTitle);
  await sleep(2500);
  const toasts=await p.evaluate(()=>window.__toasts||[]).catch(()=>[]);
  const after=reopen().prepare('SELECT title,priority FROM tasks WHERE id=?').get(seedId);
  result.editRefused={toasts,url:p.url(),stillOnForm:p.url().includes('accounts-task-form.html'),dbTitle:after&&after.title,dbOk:!!(after&&after.title===before.title)};
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click5-edit-refused-'+tag+'.png'});
 }
 fs.writeFileSync('/tmp/click5-'+tag+'.json',JSON.stringify(result,null,1));
 console.log(JSON.stringify(result,null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});

// WHAT THIS PROVES: Click proof for the accounts task form: create a task and edit it, with the database read before and after.
// HOW TO RUN: node tools/click4.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Click pass, rows: create a task, edit a task. Random port, both readings
// (database before/after through a reopened connection, and the screen).
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click4-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const out=[];
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const fd=fs.openSync(path.join(SCRATCH,'log'),'a');
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:['ignore',fd,fd]});
 let healthy=false;
 for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){healthy=true;break;}}catch(_){} await sleep(300);}
 if(!healthy){console.log('FAIL server never answered health on '+PORT);srv.kill('SIGKILL');process.exit(1);}
 let db=new DatabaseSync(DB);
 const reopen=()=>{try{db.close();}catch(e){} db=new DatabaseSync(DB); return db;};
 const login=async(phone)=>{const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:PW})});const j=await r.json();return j.token||(j.data&&j.data.token);};
 const accTok=await login('01156379993');
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mkPage=async(tok)=>{const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},tok); return p;};

 const stamp=Date.now();
 const title1='مهمة اختبار النقر '+stamp;
 const title2='مهمة اختبار النقر بعد التعديل '+stamp;

 const page=await mkPage(accTok);
 await page.goto(BASE+'/accounts-task-form.html',{waitUntil:'domcontentloaded'}); await sleep(2500);
 const filled=await page.evaluate((t)=>{
   const set=(id,v)=>{const el=document.getElementById(id); if(!el)return false; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true;};
   const a=set('tsk-f-title',t);
   set('tsk-f-desc','وصف مكتوب من اختبار النقر.');
   set('tsk-f-priority','urgent');
   const b=document.getElementById('tsk-form-save-btn'); if(!b)return 'no-save-button';
   b.click();
   return a?'filled':'no-title';
 },title1);
 await sleep(3000);
 const created=(()=>{const c=reopen();return c.prepare('SELECT id,title,priority,status,assigned_user_id,created_by_user_id FROM tasks WHERE title=?').get(title1);})();
 const urlAfterCreate=page.url();
 const screenCreate=await page.evaluate((t)=>document.body.innerText.includes(t),title1).catch(()=>false);
 await page.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click4-task-create.png'});
 out.push({flow:'create-task',filled,urlAfterCreate,dbRow:created||null,dbOk:!!created,screenShowsTitle:screenCreate});

 let editResult={flow:'edit-task',skipped:'no task row was created'};
 if(created){
   await page.goto(BASE+'/accounts-task-form.html?id='+encodeURIComponent(created.id),{waitUntil:'domcontentloaded'}); await sleep(2500);
   const before=reopen().prepare('SELECT title,priority,status FROM tasks WHERE id=?').get(created.id);
   const edited=await page.evaluate((args)=>{
     const set=(id,v)=>{const el=document.getElementById(id); if(!el)return false; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true;};
     set('tsk-f-title',args.t);
     set('tsk-f-priority','low');
     const b=document.getElementById('tsk-form-save-btn'); if(!b)return 'no-save-button';
     b.click(); return 'clicked';
   },{t:title2});
   await sleep(3000);
   const after=reopen().prepare('SELECT title,priority,status FROM tasks WHERE id=?').get(created.id);
   const urlAfterEdit=page.url();
   const screenEdit=await page.evaluate((t)=>document.body.innerText.includes(t),title2).catch(()=>false);
   await page.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click4-task-edit.png'});
   editResult={flow:'edit-task',edited,before,after,urlAfterEdit,dbOk:!!(after&&after.title===title2&&after.priority==='low'),screenShowsNewTitle:screenEdit};
 }
 out.push(editResult);

 const p2=await mkPage(accTok);
 await p2.setRequestInterception(true);
 p2.on('request',(req)=>{ if(req.method()==='POST'&&req.url().endsWith('/api/accounts/tasks')){
     req.respond({status:500,contentType:'application/json',body:JSON.stringify({success:false,error:'TEST_REFUSED'})});
   } else req.continue(); });
 await p2.goto(BASE+'/accounts-task-form.html',{waitUntil:'domcontentloaded'}); await sleep(2500);
 const refusedTitle='مهمة مرفوضة '+stamp;
 await p2.evaluate((t)=>{const el=document.getElementById('tsk-f-title'); el.value=t; el.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('tsk-form-save-btn').click();},refusedTitle);
 await sleep(2500);
 const toastText=await p2.evaluate(()=>{const nodes=[...document.querySelectorAll('*')].filter(n=>n.children.length===0&&/تم إنشاء المهمة بنجاح/.test(n.textContent||''));return nodes.map(n=>n.textContent.trim()).slice(0,3);});
 const dbRefused=reopen().prepare('SELECT count(*) c FROM tasks WHERE title=?').get(refusedTitle).c;
 await p2.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click4-toast-refused.png'});
 out.push({flow:'toast-on-refused-save',successToastShown:toastText.length>0,toastText,dbRows:dbRefused});

 fs.writeFileSync('/tmp/click4.json',JSON.stringify({port:PORT,out},null,1));
 console.log(JSON.stringify({port:PORT,out},null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,600));process.exit(1);});

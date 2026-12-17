// WHAT THIS PROVES: Click proof of a real server refusal on the task form, and of the completion toast on the task details page.
// HOW TO RUN: node tools/click6.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Two probes on a random port:
//  1. a save the SERVER itself refuses (invalid status, its own validation),
//  2. the task-details completion toast when the status route fails.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click6-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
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
 const result={port:PORT};

 // ---- 1. real server refusal: the form sends a status the server's own check rejects
 {
  const p=await mkPage(accTok);
  const net=[];
  p.on('response',async r=>{ const u=r.url(); if(u.includes('/api/accounts/tasks')) net.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status()); });
  await p.goto(BASE+'/accounts-task-form.html',{waitUntil:'domcontentloaded'}); await sleep(2000);
  const title='مهمة برفض حقيقي '+Date.now();
  const acted=await p.evaluate((t)=>{
    const el=document.getElementById('tsk-f-title'); el.value=t; el.dispatchEvent(new Event('input',{bubbles:true}));
    const sel=document.getElementById('tsk-f-status');
    const o=document.createElement('option'); o.value='bogus_status'; o.textContent='bogus'; sel.appendChild(o); sel.value='bogus_status';
    sel.dispatchEvent(new Event('change',{bubbles:true}));
    document.getElementById('tsk-form-save-btn').click();
    return 'clicked';
  },title);
  await sleep(2500);
  const toasts=await p.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>n.children.length===0&&/(تعذّر|تم إنشاء)/.test(n.textContent||'')).map(n=>n.textContent.trim()).slice(0,4));
  const rows=reopen().prepare('SELECT count(*) c FROM tasks WHERE title=?').get(title).c;
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click6-real-refusal.png'});
  result.realServerRefusal={acted,net,toasts,url:p.url(),stillOnForm:p.url().includes('accounts-task-form.html'),dbRows:rows};
 }
 // ---- 2. the completion toast on the details page when the status route fails
 {
  const mk=await fetch(BASE+'/api/accounts/tasks',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+accTok},body:JSON.stringify({title:'مهمة حالة '+Date.now()})}).then(r=>r.json());
  const id=mk&&mk.data&&mk.data.id;
  const p=await mkPage(accTok);
  await p.setRequestInterception(true);
  p.on('request',(req)=>{ if(/\/api\/accounts\/tasks\/[^/]+\/status$/.test(req.url())) req.respond({status:500,contentType:'application/json',body:JSON.stringify({success:false,error:'TEST_REFUSED'})}); else req.continue(); });
  await p.goto(BASE+'/accounts-task-details.html?id='+encodeURIComponent(id),{waitUntil:'domcontentloaded'}); await sleep(2500);
  const btn=await p.evaluate(()=>{const b=document.querySelector('[data-set-status="completed"]'); if(!b)return 'no-button'; b.click(); return 'clicked';});
  await sleep(2500);
  const toasts=await p.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>n.children.length===0&&/(اكتملت|تم إتمام|تعذّر)/.test(n.textContent||'')).map(n=>n.textContent.trim()).slice(0,4));
  const st=reopen().prepare('SELECT status FROM tasks WHERE id=?').get(id);
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click6-status-refused.png'});
  result.statusToastRefused={id,btn,toasts,dbStatus:st&&st.status,dbOk:!!(st&&st.status!=='completed')};
 }
 fs.writeFileSync('/tmp/click6.json',JSON.stringify(result,null,1));
 console.log(JSON.stringify(result,null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});

// WHAT THIS PROVES: the payments pages for backup, archive and alerts, pressed and
// read back. A manual backup and a pre-deployment backup are run from the page, the
// archive row each one writes is read from backup_runs with its file on disk, a
// restore check is run against the backup it belongs to, and the alerts feed is asked
// what it actually holds.
// HOW TO RUN: node tools/proof-payments-backup-alerts.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'bkpalert-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const BKDIR=path.join(SCRATCH,'b');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:BKDIR,
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
const dirFiles=()=>{try{return fs.readdirSync(BKDIR).map(f=>({f,size:fs.statSync(path.join(BKDIR,f)).size}));}catch(e){return [];}};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{},backupDir:BKDIR};
 out.before={runs:q('SELECT count(*) c FROM backup_runs'),files:dirFiles()};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/admin/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,220);}catch(_){}writes.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);

 // 1. the backup page: a manual backup, then a pre-deployment one
 await p.goto(BASE+'/admin-payments-backup.html',{waitUntil:'domcontentloaded'}); await sleep(3600);
 const page1=await p.evaluate(()=>({
   manual:Boolean(document.getElementById('bkp-run-man')),
   pre:Boolean(document.getElementById('bkp-run-pre')),
   scope:document.getElementById('bkp-scope')?document.getElementById('bkp-scope').value:null,
   archiveText:(document.querySelectorAll('section')[1]||{}).innerText?document.querySelectorAll('section')[1].innerText.replace(/\s+/g,' ').trim().slice(0,180):null
 }));
 const b1=writes.length;
 await p.evaluate(()=>{const b=document.getElementById('bkp-run-man');if(b)b.click();});
 await sleep(4500);
 const manualWrites=writes.slice(b1);
 const afterManual=q('SELECT id,reference,kind,status,trigger_source,size_bytes,integrity FROM backup_runs ORDER BY rowid DESC LIMIT 2');
 const b2=writes.length;
 await p.evaluate(()=>{const b=document.getElementById('bkp-run-pre');if(b)b.click();});
 await sleep(4500);
 out.steps.backup={page:page1,manualWrites,afterManual,preWrites:writes.slice(b2),
   rows:q('SELECT id,reference,kind,status,trigger_source,size_bytes,integrity FROM backup_runs ORDER BY rowid DESC LIMIT 4'),
   files:dirFiles()};

 // 2. the restore check on the newest successful backup
 const newest=(q("SELECT id,reference FROM backup_runs WHERE kind='backup' AND status='success' ORDER BY rowid DESC LIMIT 1")[0]||{});
 const b3=writes.length;
 const pressedRestore=await p.evaluate(async()=>{
   const btn=document.querySelector('[data-rst-bkp]');
   if(!btn) return {found:false};
   const id=btn.getAttribute('data-rst-bkp');
   btn.click();
   return {found:true,id};
 });
 await sleep(5000);
 out.steps.restore={newest,pressedRestore,writes:writes.slice(b3),
   rows:q("SELECT id,reference,kind,status,integrity,notes FROM backup_runs ORDER BY rowid DESC LIMIT 3").length?q("SELECT * FROM backup_runs ORDER BY rowid DESC LIMIT 3"):[],
   restoreRows:q("SELECT * FROM backup_runs WHERE kind='restore' ORDER BY rowid DESC LIMIT 2")};

 // 3. the alerts feed
 await p.goto(BASE+'/admin-payments-alerts.html',{waitUntil:'domcontentloaded'}); await sleep(3400);
 out.steps.alerts=await p.evaluate(async()=>{
   const feed=document.getElementById('adm-live-feed');
   const r=await fetch('/api/admin/payments/notices',{credentials:'include'});
   const body=await r.json().catch(()=>({}));
   return {feedPresent:Boolean(feed),feedText:feed?feed.innerText.replace(/\s+/g,' ').trim().slice(0,260):null,
           noticesStatus:r.status,noticeCount:(body.items||body.data||[]).length,
           openQuestion:[...document.querySelectorAll('p')].map(e=>e.innerText).find(t=>t&&t.includes('سؤال مفتوح'))?'shown':null};
 });
 out.errors=errs.slice();
 out.screenshot='/downloads/payments-backup.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

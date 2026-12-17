// WHAT THIS PROVES: the pages over the reconciliation case engine. The list shows a
// case with the company, kind and difference and links to the case itself; the case
// page shows every field the table holds and moves the case through the states the
// engine already supports, writing each change and its audit row.
//
// NOTE ON THE FIXTURE: nothing in the product creates a reconciliation case yet, so
// this harness inserts two rows directly to have something to open. That is a test
// fixture, not a claim that the product opens cases.
// HOW TO RUN: node tools/proof-reconciliation-cases.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'recon-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
const exec=(sql,a=[])=>{const db=new DatabaseSync(DB);try{db.prepare(sql).run(...a);}finally{db.close();}};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 // two cases: one to walk through the states, one to show what the route allows
 const booking=(q('SELECT id,company_id FROM bookings LIMIT 1')[0]||{});
 const adminUser=(q("SELECT id FROM users WHERE role='super_admin' LIMIT 1")[0]||{}).id||null;
 const stamp=Date.now();
 exec('INSERT INTO reconciliation_cases (id,kind,booking_id,difference_piastres,explanation,status,owner_user_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
   ['RC-TEST-'+stamp,'booking',booking.id||null,125050,'فرق بين المبلغ المحصل والمبلغ المسجل على الحجز.','open',adminUser,new Date().toISOString()]);
 exec('INSERT INTO reconciliation_cases (id,kind,booking_id,difference_piastres,explanation,status,owner_user_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
   ['RC-TEST2-'+stamp,'payment',booking.id||null,50000,'دفعة مسجلة مرتين.','resolved',adminUser,new Date().toISOString()]);
 out.cases=q('SELECT id,kind,status,difference_piastres,resolved_at FROM reconciliation_cases ORDER BY rowid');
 out.auditBefore=q("SELECT count(*) c FROM audit_log WHERE entity_type='reconciliation_case'");

 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/admin/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,180);}catch(_){}writes.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);

 // 1. the list shows the case and links to it
 await p.goto(BASE+'/admin-payments-reconciliation.html',{waitUntil:'domcontentloaded'}); await sleep(3800);
 out.steps.list=await p.evaluate((cid)=>{
   const cards=[...document.querySelectorAll('.adm-usr-dir-card')];
   const card=cards.find(c=>c.innerText.includes(cid));
   const link=card?card.querySelector('a[href*="admin-reconciliation-case.html"]'):null;
   const banner=[...document.querySelectorAll('p')].map(e=>e.innerText).find(t=>t&&t.includes('لم تُعتمد بعد'));
   return {cards:cards.length,cardFound:Boolean(card),cardText:card?card.innerText.replace(/\s+/g,' ').trim().slice(0,220):null,
           link:link?link.getAttribute('href'):null,bannerShown:Boolean(banner)};
 },out.cases[0].id);

 // 2. the case page, and the states walked through it
 const caseId=out.cases[0].id;
 await p.goto(BASE+'/admin-reconciliation-case.html?id='+encodeURIComponent(caseId),{waitUntil:'domcontentloaded'}); await sleep(3200);
 out.steps.casePage=await p.evaluate(()=>({
   title:(document.getElementById('case-title')||{}).textContent,
   detail:(document.getElementById('case-detail')||{}).innerText.replace(/\s+/g,' ').trim().slice(0,420),
   badge:[...document.querySelectorAll('p')].map(e=>e.innerText).find(t=>t&&t.includes('لم تُعتمد بعد'))||null,
   actionsVisible:!document.getElementById('case-actions').hidden
 }));
 const walk=[];
 for(const status of ['investigating','resolved']){
   const b=writes.length;
   const pressed=await p.evaluate((s)=>{const btn=document.querySelector('[data-case-status="'+s+'"]');if(!btn)return false;btn.click();return true;},status);
   await sleep(2600);
   walk.push({status,pressed,writes:writes.slice(b),row:q('SELECT id,status,resolved_at FROM reconciliation_cases WHERE id=?',[caseId])});
 }
 out.steps.walk=walk;
 out.steps.auditAfter=q("SELECT action,before_json,after_json FROM audit_log WHERE entity_type='reconciliation_case' ORDER BY rowid DESC LIMIT 4");
 // the case page shows that path back to the person reading it
 await p.goto(BASE+'/admin-reconciliation-case.html?id='+encodeURIComponent(caseId),{waitUntil:'domcontentloaded'}); await sleep(2600);
 out.steps.historyOnPage=await p.evaluate(()=>{
   const box=document.getElementById('case-history');
   return {text:box?box.innerText.replace(/\s+/g,' ').trim().slice(0,300):null,rows:box?box.querySelectorAll('tbody tr').length:0};
 });

 // 3. what the route allows from a closed case: the open question, recorded, not fixed
 const closed=out.cases[1].id;
 out.steps.routeAllows=await p.evaluate(async(cid)=>{
   const post=async(s)=>{const r=await fetch('/api/admin/reconciliation/cases/'+encodeURIComponent(cid)+'/status',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({status:s,note:'إثبات سلوك المسار'})});return r.status;};
   const back=await post('open');
   return {fromResolvedToOpen:back};
 },closed);
 out.steps.routeAllows.row=q('SELECT id,status,resolved_at FROM reconciliation_cases WHERE id=?',[closed]);
 out.errors=errs.slice();
 out.screenshot='/downloads/reconciliation-case.png';
 await p.goto(BASE+'/admin-reconciliation-case.html?id='+encodeURIComponent(caseId),{waitUntil:'domcontentloaded'}); await sleep(2200);
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

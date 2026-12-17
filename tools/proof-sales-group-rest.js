// WHAT THIS PROVES: the last unpressed controls in the sales page group. The bulk
// stage change on the customers list through its own dialog, the program
// recommendation, the saved sales script, and the documents side of the program
// page (its history tab), each read back from the database.
// HOW TO RUN: node tools/proof-sales-group-rest.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'salesrest-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/sales/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}writes.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 const step=async(name,fn)=>{const b=writes.length;errs.length=0;let extra={};try{extra=await fn()||{};}catch(e){extra={threw:String(e.message).slice(0,160)};}await sleep(400);
   out.steps[name]=Object.assign({writes:writes.slice(b),errors:errs.slice()},extra);};

 // 1. the bulk stage change, through the list's own dialog
 await step('bulkStageChange',async()=>{
   await p.goto(BASE+'/sales-customers.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
   const before=q("SELECT id,stage FROM sales_customers WHERE stage='fresh_lead' LIMIT 4");
   const staged=await p.evaluate(()=>{
     const all=document.getElementById('cust-select-all');
     if(all){all.checked=true;all.dispatchEvent(new Event('change',{bubbles:true}));}
     const sel=document.getElementById('cust-bulk-action-sel');
     const opt=[...sel.options].find(o=>o.value==='stage:follow_up');
     if(!opt) return {noOption:true,options:[...sel.options].map(o=>o.value)};
     sel.value='stage:follow_up'; sel.dispatchEvent(new Event('change',{bubbles:true}));
     return {selected:document.getElementById('cust-bulk-apply').disabled?0:'some',choice:sel.value};
   });
   await sleep(500);
   const dialogOpened=await p.evaluate(()=>{
     const btn=document.getElementById('cust-bulk-apply'); if(btn) btn.click();
     const dlg=document.getElementById('cust-bulk-dialog');
     return {open:Boolean(dlg&&dlg.open),body:dlg?document.getElementById('bulk-dlg-body').textContent.trim():null};
   });
   await sleep(600);
   // the dialog's own confirm path
   await p.evaluate(()=>{const d=document.getElementById('cust-bulk-dialog');if(d&&d.open)d.close('confirm');});
   await sleep(3000);
   return {before,staged,dialogOpened,after:q("SELECT id,stage FROM sales_customers WHERE id IN ('CUS-D-101','CUS-D-102','CUS-D-103','CUS-D-104')"),
           history:q('SELECT count(*) c FROM sales_customer_history')};
 });

 // 2. the recommendation and the saved script on a program's page
 await step('programRecommendAndScript',async()=>{
   await p.goto(BASE+'/sales-program-details.html?id=PRG-UMR-RAJAB',{waitUntil:'domcontentloaded'}); await sleep(3500);
   const recBefore=q('SELECT count(*) c FROM sales_program_recommendations');
   const rec=await p.evaluate(()=>{
     const sel=document.getElementById('pd-rec-customer');
     const out={selectFound:Boolean(sel)};
     // the first option is the placeholder, so the first real customer is the target
     const real=sel?[...sel.options].find(o=>o.value):null;
     if(real){out.customer=real.value;sel.value=real.value;sel.dispatchEvent(new Event('change',{bubbles:true}));}
     const b=document.getElementById('pd-rec-submit');
     if(b){b.click();out.clicked=true;}
     return out;
   });
   await sleep(2400);
   // the assistant tab holds the script editor
   await p.evaluate(()=>{const t=document.querySelector('[data-pd-tab="assistant"]');if(t)t.click();});
   await sleep(1500);
   const script=await p.evaluate(()=>{
     const set=(id,v)=>{const e=document.getElementById(id);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));return true;};
     set('sa-out-1','افتتاحية إثبات الكتابة');
     set('sa-cust-name','مصطفى كامل السيد');
     const b=document.getElementById('sa-save-btn');
     if(b){b.click();return {clicked:true};}
     return {clicked:false};
   });
   await sleep(2400);
   return {recBefore,rec,recommendations:q('SELECT id,customer_id,program_id FROM sales_program_recommendations ORDER BY rowid DESC LIMIT 2'),
           script,scripts:q('SELECT id,program_id,title,is_prototype FROM sales_saved_scripts ORDER BY rowid DESC LIMIT 2')};
 });

 // 3. the documents side: the program page's history tab
 await step('programHistoryTab',async()=>{
   await p.goto(BASE+'/sales-program-details.html?id=PRG-UMR-RAJAB',{waitUntil:'domcontentloaded'}); await sleep(3200);
   const pressed=await p.evaluate(()=>{const t=document.querySelector('[data-pd-tab="history"]');if(!t)return false;t.click();return true;});
   await sleep(1500);
   const body=await p.evaluate(()=>{const e=document.getElementById('pd-body-history');return e?{text:e.innerText.replace(/\s+/g,' ').trim().slice(0,320),rows:e.querySelectorAll('tr,.sls-list-item').length}:null;});
   return {pressed,body,changelogRows:q('SELECT count(*) c FROM sales_program_changelog')};
 });
 out.screenshot='/downloads/sales-group-rest.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

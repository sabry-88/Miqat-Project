// WHAT THIS PROVES: the writes on the sales page group that carries statuses,
// workflow, ratings and documents. Each control is pressed on its own page and the
// result is read back from the database, not off the toast:
//   a customer comment, a program favourite, a program pin, a program data-error
//   report, and a permission request.
// HOW TO RUN: node tools/proof-sales-pages-group.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'salesgrp-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
const count=(t)=>{const r=q('SELECT count(*) c FROM "'+t+'"');return (r[0]&&r[0].c)||0;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 const TABLES=['sales_customer_comments','sales_program_favorites','sales_pinned_items','sales_program_error_reports','permission_requests','sales_customer_history','sales_followup_history'];
 out.tables=TABLES.filter(t=>q("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[t]).length);
 out.before={}; out.tables.forEach(t=>out.before[t]=count(t));
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/sales/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}writes.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 const step=async(name,fn)=>{const b=writes.length;errs.length=0;let extra={};try{extra=await fn()||{};}catch(e){extra={threw:String(e.message).slice(0,160)};}await sleep(400);
   out.steps[name]=Object.assign({writes:writes.slice(b),errors:errs.slice()},extra);};

 // 1. a comment on a customer's file (statuses and workflow live on this page)
 await step('customerComment',async()=>{
   await p.goto(BASE+'/sales-customer-details.html?id=CUS-D-111',{waitUntil:'domcontentloaded'}); await sleep(3000);
   const tabs=await p.evaluate(()=>[...document.querySelectorAll('[data-tab],.fup-tab-btn,.sls-tab-btn')].map(b=>({t:b.textContent.trim().slice(0,20),k:b.getAttribute('data-tab')})).slice(0,6));
   // the comment form lives on its own tab; open every tab that exists and look again
   await p.evaluate(()=>{const b=document.querySelector('[data-tab="comments"]');if(b)b.click();});
   await sleep(1200);
   const filled=await p.evaluate(()=>{
     const i=document.getElementById('cd-comment-input');
     if(!i) return {found:false};
     i.value='ملاحظة إثبات: العميل طلب تعديل موعد السفر.'; i.dispatchEvent(new Event('input',{bubbles:true}));
     const f=document.getElementById('cd-comment-form');
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {found:true};
   });
   await sleep(2400);
   return {tabs,filled,rows:q('SELECT id,customer_id,comment FROM sales_customer_comments ORDER BY rowid DESC LIMIT 2')};
 });

 // 2. a favourite and a pin on a program, which is what the desk's shortlist is built from
 await step('programFavouriteAndPin',async()=>{
   await p.goto(BASE+'/sales-company-programs.html?companyId=CMP-NOUR',{waitUntil:'domcontentloaded'}); await sleep(3200);
   const before={fav:q('SELECT count(*) c FROM sales_program_favorites'),pins:q('SELECT count(*) c FROM sales_pinned_items')};
   const pressed=await p.evaluate(async()=>{
     const fav=document.querySelector('[data-action="fav"]');
     const pin=document.querySelector('[data-action="pin-program"]');
     const out={favFound:Boolean(fav),pinFound:Boolean(pin)};
     if(fav){fav.click();out.favClicked=true;}
     return out;
   });
   await sleep(2200);
   const pressedPin=await p.evaluate(()=>{
     const pin=document.querySelector('[data-action="pin-program"]');
     if(!pin) return {pinFound:false};
     pin.click(); return {pinFound:true};
   });
   await sleep(2200);
   return {before,pressed,pressedPin,
     favorites:q('SELECT * FROM sales_program_favorites ORDER BY rowid DESC LIMIT 3'),
     pins:q('SELECT * FROM sales_pinned_items ORDER BY rowid DESC LIMIT 3')};
 });

 // 3. a data-error report against a program
 await step('programErrorReport',async()=>{
   await p.goto(BASE+'/sales-program-report.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
   const filled=await p.evaluate(()=>{
     const set=(id,v)=>{const e=document.getElementById(id);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;};
     const prog=document.getElementById('rpt-program');
     let progVal=null;
     if(prog&&prog.options.length){progVal=prog.options[0].value;set('rpt-program',progVal);}
     const field=document.getElementById('rpt-field');
     if(field&&field.options.length){set('rpt-field',field.options[0].value);}
     set('rpt-current','٥٠٠٠٠'); set('rpt-suggested','٥٥٠٠٠');
     set('rpt-details','السعر المنشور لا يطابق عرض الشركة لهذا البرنامج.');
     const f=document.getElementById('rpt-form');
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {program:progVal};
   });
   await sleep(2400);
   return {filled,status:await p.evaluate(()=>{const s=document.getElementById('rpt-status');return s?s.textContent.trim():null;}),
     rows:q('SELECT id,program_id,field_name,status FROM sales_program_error_reports ORDER BY rowid DESC LIMIT 2')};
 });

 // 4. a permission request from the profile pages
 await step('permissionRequest',async()=>{
   await p.goto(BASE+'/sales-profile-permission.html',{waitUntil:'domcontentloaded'}); await sleep(3000);
   const filled=await p.evaluate(()=>{
     const key=document.getElementById('perm-key');
     let keyVal=null;
     if(key&&key.options.length){keyVal=key.options[0].value;key.value=keyVal;key.dispatchEvent(new Event('change',{bubbles:true}));}
     const r=document.getElementById('perm-reason');
     if(r){r.value='أحتاج الصلاحية لمتابعة ملفات العملاء المسندة إليّ.';r.dispatchEvent(new Event('input',{bubbles:true}));}
     const f=document.getElementById('perm-req-form');
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {key:keyVal};
   });
   await sleep(2400);
   return {filled,status:await p.evaluate(()=>{const s=document.getElementById('perm-req-status');return s?s.textContent.trim():null;}),
     rows:q('SELECT id,reference,source,permission_key,status FROM permission_requests ORDER BY rowid DESC LIMIT 2'),
     activity:q("SELECT action_type,ref_id FROM sales_activity_log ORDER BY rowid DESC LIMIT 2")};
 });
 out.after={}; out.tables.forEach(t=>out.after[t]=count(t));
 out.screenshot='/downloads/sales-group-writes.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

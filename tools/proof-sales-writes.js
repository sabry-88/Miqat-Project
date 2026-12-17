// WHAT THIS PROVES: the remaining write controls on the sales side. Signs in as the
// seeded sales user and, page by page, presses the control that writes and then
// reads the row back from the database: a followup created, the same followup
// completed, another cancelled, a lead request submitted, a customer edited, a
// customer cancelled, a notification marked read and deleted.
// HOW TO RUN: node tools/proof-sales-writes.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'saleswrites-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,args=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...args);}catch(e){r=[{error:e.message}];}db.close();return r;};
const tables=()=>q("SELECT name FROM sqlite_master WHERE type='table'").map(r=>r.name);
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 const allTables=tables();
 out.relevantTables=allTables.filter(t=>/follow|lead|customer|notif|complain|request/i.test(t));
 const count=(t)=>{const r=q('SELECT count(*) c FROM "'+t+'"');return (r[0]&&r[0].c)||0;};
 const snapshot=()=>{const o={};out.relevantTables.forEach(t=>o[t]=count(t));return o;};
 out.before=snapshot();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1000});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if((m==='POST'||m==='PATCH'||m==='PUT'||m==='DELETE')&&r.url().includes('/api/sales/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}writes.push({method:m,url:r.url().replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 const step=async(name,fn)=>{const b=writes.length;errs.length=0;let extra={};try{extra=await fn()||{};}catch(e){extra={threw:String(e.message).slice(0,160)};}await sleep(400);
   out.steps[name]=Object.assign({writes:writes.slice(b),errors:errs.slice()},extra);};

 // 1. a followup, created from the form
 await step('followupCreate',async()=>{
   await p.goto(BASE+'/sales-followup-form.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
   const filled=await p.evaluate(()=>{
     const set=(el,v)=>{if(!el)return false;el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;};
     const sel=document.querySelector('select[id^="fup-cust"],#fup-customer,select');
     if(sel&&sel.options.length>1)set(sel,sel.options[1].value);
     const due=document.querySelector('#fup-due,input[type="datetime-local"]');
     if(due){const d=new Date(Date.now()+86400000);d.setSeconds(0,0);const pad=n=>String(n).padStart(2,'0');
       set(due,d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes()));}
     set(document.getElementById('fup-purpose'),'متابعة إثبات الكتابة');
     set(document.getElementById('fup-notes'),'متابعة أُنشئت من صفحة المبيعات لإثبات أن النموذج يكتب.');
     const form=document.getElementById('fup-form')||document.querySelector('form');
     if(form){if(form.requestSubmit)form.requestSubmit();else form.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {customer:sel?sel.value:null,due:due?due.value:null};
   });
   await sleep(2500);
   return {filled,status:await p.evaluate(()=>{const s=document.getElementById('fup-status');return s&&!s.hidden?s.textContent.trim():null;})};
 });
 const fups=q("SELECT id,status,due_at,customer_id FROM sales_followups ORDER BY rowid DESC LIMIT 3").filter(r=>!r.error);
 out.latestFollowups=fups;

 // 2. the same followup, completed from its own page
 const newFup=(fups[0]||{}).id;
 await step('followupComplete',async()=>{
   if(!newFup) return {skipped:'no followup row to open'};
   await p.goto(BASE+'/sales-followup-details.html?id='+encodeURIComponent(newFup),{waitUntil:'domcontentloaded'}); await sleep(2800);
   // The decision button opens the panel; the panel's own submit is the write.
   const btn=await p.evaluate(()=>{const b=document.getElementById('btn-decision-complete');if(!b)return null;b.click();return 'btn-decision-complete';});
   await sleep(900);
   const submitted=await p.evaluate(()=>{const b=document.getElementById('btn-complete-submit');if(!b)return null;b.click();return 'btn-complete-submit';});
   await sleep(2200);
   return {pressed:btn,submitted,row:q('SELECT id,status FROM sales_followups WHERE id=?',[newFup])};
 });

 // 3. another followup, cancelled
 await step('followupCancel',async()=>{
   const rows=q("SELECT id FROM sales_followups WHERE status NOT IN ('completed','cancelled') ORDER BY rowid DESC LIMIT 5").filter(r=>!r.error&&r.id!==newFup);
   const target=(rows[0]||{}).id;
   if(!target) return {skipped:'no open followup left to cancel'};
   await p.goto(BASE+'/sales-followup-details.html?id='+encodeURIComponent(target),{waitUntil:'domcontentloaded'}); await sleep(2800);
   const btn=await p.evaluate(()=>{const b=document.getElementById('btn-decision-cancel');if(!b)return null;b.click();return 'btn-decision-cancel';});
   await sleep(900);
   const submitted=await p.evaluate(()=>{const r=document.getElementById('cancel-reason');if(r){r.value='سبب إثبات الكتابة';r.dispatchEvent(new Event('input',{bubbles:true}));}
     const b=document.getElementById('btn-cancel-submit');if(!b)return null;b.click();return 'btn-cancel-submit';});
   await sleep(2200);
   return {target,pressed:btn,submitted,row:q('SELECT id,status FROM sales_followups WHERE id=?',[target])};
 });

 // 4. a lead assignment request
 await step('leadRequest',async()=>{
   await p.goto(BASE+'/sales-lead-request.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
   const filled=await p.evaluate(()=>{
     const set=(id,v)=>{const el=document.getElementById(id);if(!el)return false;el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;};
     set('lr-name','عميل إثبات الكتابة');
     set('lr-phone','01000000999');
     set('lr-wa','01000000999');
     const gov=document.getElementById('lr-gov'); if(gov&&gov.options.length>1)set('lr-gov',gov.options[1].value);
     const prog=document.getElementById('lr-prog'); if(prog&&prog.options.length>1)set('lr-prog',prog.options[1].value);
     set('lr-notes','طلب إسناد من صفحة المبيعات لإثبات أن النموذج يكتب.');
     const f=document.getElementById('lr-form'); if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {gov:gov?gov.value:null,prog:prog?prog.value:null};
   });
   await sleep(2400);
   return {filled,status:await p.evaluate(()=>{const s=document.getElementById('lr-status');return s&&!s.hidden?s.textContent.trim():null;}),
           row:q("SELECT * FROM sales_lead_requests ORDER BY rowid DESC LIMIT 1")};
 });

 // 5. a customer edited
 await step('customerEdit',async()=>{
   await p.goto(BASE+'/sales-customer-edit.html?id=CUS-D-111',{waitUntil:'domcontentloaded'}); await sleep(2800);
   const before=q("SELECT id,name_ar,phone,governorate FROM sales_customers WHERE id='CUS-D-111'");
   const filled=await p.evaluate(()=>{
     const f=[...document.querySelectorAll('form')][0];
     const inputs=[...document.querySelectorAll('input[type="text"],input[type="tel"],textarea')].filter(e=>e.offsetParent!==null);
     if(inputs[0]){inputs[0].value='مصطفى كامل السيد المعدل';inputs[0].dispatchEvent(new Event('input',{bubbles:true}));}
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {fields:inputs.length};
   });
   await sleep(2400);
   return {filled,before,after:q("SELECT id,name_ar,phone,governorate FROM sales_customers WHERE id='CUS-D-111'")};
 });

 // 6. a customer cancelled
 await step('customerCancel',async()=>{
   await p.goto(BASE+'/sales-customer-cancel.html?id=CUS-D-113',{waitUntil:'domcontentloaded'}); await sleep(2800);
   const before=q("SELECT id,stage,cancellation_reason FROM sales_customers WHERE id='CUS-D-113'");
   const filled=await p.evaluate(()=>{
     const sel=document.querySelector('select');
     if(sel&&sel.options.length>1){sel.value=sel.options[1].value;sel.dispatchEvent(new Event('change',{bubbles:true}));}
     const f=[...document.querySelectorAll('form')][0];
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {reason:sel?sel.value:null};
   });
   await sleep(2400);
   return {filled,before,after:q("SELECT id,stage,cancellation_reason FROM sales_customers WHERE id='CUS-D-113'"),
           history:q("SELECT event_type,prev_status,new_status,reason FROM sales_customer_history WHERE customer_id='CUS-D-113' ORDER BY rowid DESC LIMIT 2")};
 });

 // 7. notifications: marked read, then deleted
 await step('notifications',async()=>{
   await p.goto(BASE+'/sales-notifications.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
   const rows=await p.evaluate(()=>({read:[...document.querySelectorAll('[data-read]')].length,del:[...document.querySelectorAll('[data-del]')].length}));
   const before=out.relevantTables.filter(t=>/notif/i.test(t)).map(t=>({[t]:count(t)}));
   let pressed=null;
   if(rows.read){
     pressed=await p.evaluate(()=>{const b=document.querySelector('[data-read]');if(!b)return null;const id=b.getAttribute('data-read');b.click();return id;});
     await sleep(2000);
   }
   // Then the delete control on another notification.
   let deleted=null;
   if(rows.del){
     deleted=await p.evaluate(()=>{const b=document.querySelector('[data-del]');if(!b)return null;const id=b.getAttribute('data-del');b.click();return id;});
     await sleep(2000);
   }
   // A notification that is not there must not report success: the route is asked
   // for a made-up id and for the employee's own row, so the difference is visible.
   const notFound=await p.evaluate(async()=>{
     const g=async(u,m)=>{const r=await fetch(u,{method:m,credentials:'include'});return r.status;};
     return {readMissing:await g('/api/sales/notifications/SNTF-DOES-NOT-EXIST/read','PATCH'),
             deleteMissing:await g('/api/sales/notifications/SNTF-DOES-NOT-EXIST','DELETE')};
   });
   return {rows,before,pressed,deleted,notFound,
           deletedFlag:q('SELECT id,is_read,is_deleted FROM sales_notifications WHERE id=?',[deleted||'']),
           after:out.relevantTables.filter(t=>/notif/i.test(t)).map(t=>({[t]:count(t)})),
           readFlag:q('SELECT id,is_read,is_deleted FROM sales_notifications WHERE id=?',[pressed||''])};
 });

 out.after=snapshot();
 out.allErrors=errs.slice();
 out.screenshot='/downloads/sales-writes.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

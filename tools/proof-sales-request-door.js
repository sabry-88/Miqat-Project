// WHAT THIS PROVES: the door from the assignment notice to the work. A customer
// files a request, the administrator assigns it, and the sales employee follows the
// notice from the dashboard into the request itself and records the first real
// contact on it. Before this, the notice named a request and led nowhere.
// HOW TO RUN: node tools/proof-sales-request-door.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'door-')),PW='Miqat@Test1234';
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
 const mk=async(phone)=>{
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage();
   await p.setViewport({width:1400,height:1050});
   const w=[],errs=[];
   p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}w.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
   p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(ph,pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:ph,password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},phone,PW);
   return {p,w,errs};
 };
 const cust=await mk('01156379992'), admin=await mk('01156379995'), sales=await mk('01156379994');

 await cust.p.goto(BASE+'/programs.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 await cust.p.evaluate(()=>{const b=document.querySelector('[data-action="request-details"]');if(b)b.click();});
 await sleep(1200);
 await cust.p.evaluate(()=>{
   const set=(id,v)=>{const e=document.getElementById(id);if(!e)return;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
   set('reqCustomerName','أحمد محمود الشريف'); set('reqCustomerPhone','01156379992');
   const gov=document.getElementById('reqCustomerGovernorate'); if(gov){const o=[...gov.options].find(x=>x.value);if(o){gov.value=o.value;gov.dispatchEvent(new Event('change',{bubbles:true}));}}
   const n=document.querySelector('#requestFormView textarea'); if(n){n.value='استفسار عن عمرة لعائلتين.';n.dispatchEvent(new Event('input',{bubbles:true}));}
   const b=document.getElementById('requestSubmitBtn'); if(b)b.click();
 });
 await sleep(3200);
 const req=(q('SELECT id,reference FROM requests ORDER BY rowid DESC LIMIT 1')[0]||{});
 out.steps.filed={request:req,writes:cust.w.slice()};

 await admin.p.goto(BASE+'/admin-requests-distribution.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const wb=admin.w.length;
 await admin.p.evaluate((ref)=>{
   const rows=[...document.querySelectorAll('tr,div')];
   const row=rows.find(r=>r.innerText&&ref&&r.innerText.includes(ref));
   const b=(row||document).querySelector('[data-asg-btn]:not([disabled])');
   if(b)b.click();
 },req.reference);
 await sleep(2800);
 out.steps.assigned={writes:admin.w.slice(wb),assignments:q('SELECT request_id,employee_user_id FROM lead_assignments'),
   notice:q('SELECT id,title_ar,target_url FROM sales_notifications ORDER BY rowid DESC LIMIT 1')};

 // the employee follows the notice from the dashboard
 await sales.p.goto(BASE+'/sales-dashboard.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const link=await sales.p.evaluate((ref)=>{
   const items=[...document.querySelectorAll('#sls-notifications-list .sls-list-item')];
   const item=items.find(i=>i.innerText.includes(ref));
   if(!item) return {found:false,items:items.length};
   const a=item.querySelector('a[href]');
   return {found:true,href:a?a.getAttribute('href'):null,text:item.innerText.replace(/\s+/g,' ').trim().slice(0,90)};
 },req.reference);
 out.steps.noticeLink=link;
 const beforeDoor=sales.w.length;
 if(link.href){
   await sales.p.goto(BASE+'/'+link.href.replace(/^\//,''),{waitUntil:'domcontentloaded'}); await sleep(3000);
 }
 out.steps.door=await sales.p.evaluate(()=>({
   url:location.pathname+location.search,
   title:(document.getElementById('req-title')||{}).textContent,
   detail:(document.getElementById('req-detail')||{}).innerText ? document.getElementById('req-detail').innerText.replace(/\s+/g,' ').trim().slice(0,300) : null,
   actionVisible:!document.getElementById('req-action-card').hidden,
   error:document.getElementById('req-error-card').hidden?null:document.getElementById('req-error').textContent
 }));
 // the first real action: record contact on this request
 await sales.p.evaluate(()=>{
   const n=document.getElementById('req-notes');
   if(n){n.value='اتصلت بالعميل: يريد عمرة لعائلتين في رجب، وطلب عرض سعر.';n.dispatchEvent(new Event('input',{bubbles:true}));}
   const f=document.getElementById('req-contact-form');
   if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
 });
 await sleep(3200);
 out.steps.firstAction={writes:sales.w.slice(beforeDoor),
   status:await sales.p.evaluate(()=>{const s=document.getElementById('req-action-status');return s&&!s.hidden?s.textContent.trim():null;}),
   calls:q('SELECT id,employee_id,customer_id,direction,outcome,notes FROM sales_calls WHERE request_ref=? ORDER BY rowid DESC LIMIT 2',[req.id]),
   allCalls:q('SELECT count(*) c FROM sales_calls')};
 out.errors={customer:cust.errs.slice(),admin:admin.errs.slice(),sales:sales.errs.slice()};
 out.screenshot='/downloads/sales-request-door.png';
 await sales.p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

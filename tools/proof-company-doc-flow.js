// WHAT THIS PROVES: the company document flow, created through the product's own
// upload form rather than a row inserted by hand. A PDF is uploaded from the branches
// and documents page, the row lands in the documents table, and then the two review
// controls on that row are pressed and read back.
// HOW TO RUN: node tools/proof-company-doc-flow.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'docflow-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
// a small valid PDF, written here so the upload is a real file the product stores
function tinyPdf(){ return '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'; }
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 out.before=q('SELECT count(*) c FROM documents');
 const pdfPath=path.join(SCRATCH,'company-licence-test.pdf');
 fs.writeFileSync(pdfPath,tinyPdf());
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/admin/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}writes.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 await p.goto(BASE+'/admin-companies-branches-docs.html',{waitUntil:'domcontentloaded'}); await sleep(4000);

 // 1. upload through the product's own form
 const formShape=await p.evaluate(()=>{
   const f=document.getElementById('adm-doc-upload-form');
   return {formPresent:Boolean(f),
           scope:document.getElementById('adm-doc-scope')?[...document.getElementById('adm-doc-scope').options].map(o=>o.value):null,
           kinds:document.getElementById('adm-doc-kind')?[...document.getElementById('adm-doc-kind').options].map(o=>o.value):null,
           fileInput:Boolean(document.getElementById('adm-doc-file'))};
 });
 const w1=writes.length;
 let upload={skipped:'no upload form'};
 if(formShape.formPresent && formShape.fileInput){
   const input=await p.$('#adm-doc-file');
   await input.uploadFile(pdfPath);
   const chosen=await p.evaluate(()=>{
     const s=document.getElementById('adm-doc-scope');
     const k=document.getElementById('adm-doc-kind');
     // scope 'miqat' keeps the upload inside the platform's own repository
     if(s){const o=[...s.options].find(x=>x.value==='miqat')||s.options[0];s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));}
     if(k&&k.options.length){const o=[...k.options].find(x=>/licen|license|ترخيص/i.test(x.value))||k.options[0];k.value=o.value;k.dispatchEvent(new Event('change',{bubbles:true}));}
     const f=document.getElementById('adm-doc-upload-form');
     if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
     return {scope:s?s.value:null,kind:k?k.value:null,fileName:(document.getElementById('adm-doc-file').files[0]||{}).name};
   });
   await sleep(4000);
   upload={chosen,writes:writes.slice(w1),
     rows:q('SELECT id,scope,kind,filename,review_status,company_id FROM documents ORDER BY rowid DESC LIMIT 2'),
     // both lists on the page, read straight after the upload with no reload
     onScreen:await p.evaluate(()=>{const el=document.getElementById('bd-docs');return el?el.innerText.replace(/\s+/g,' ').trim().slice(0,200):null;}),
     panel:await p.evaluate(()=>{const el=document.getElementById('adm-docs-live');return el?el.innerText.replace(/\s+/g,' ').trim().slice(0,160):null;}),
     msg:await p.evaluate(()=>{const m=document.getElementById('adm-doc-msg');return m?m.textContent.trim():null;})};
 }
 out.steps.upload={formShape,upload};

 // 2. the review controls on that row
 const doc=(q('SELECT id,review_status FROM documents ORDER BY rowid DESC LIMIT 1')[0]||{});
 const w2=writes.length;
 const pressedStart=await p.evaluate(()=>{const b=document.querySelector('[data-doc-start]');if(!b)return {found:false};const id=b.getAttribute('data-doc-start');b.click();return {found:true,id};});
 await sleep(3000);
 const afterStart=q('SELECT id,review_status FROM documents WHERE id=?',[doc.id||'']);
 await p.goto(BASE+'/admin-companies-branches-docs.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const pressedApprove=await p.evaluate(()=>{const b=document.querySelector('[data-doc-approve]');if(!b)return {found:false};const id=b.getAttribute('data-doc-approve');b.click();return {found:true,id};});
 await sleep(3000);
 out.steps.review={doc,pressedStart,afterStart,pressedApprove,
   writes:writes.slice(w2),
   after:q('SELECT id,review_status FROM documents WHERE id=?',[doc.id||''])};

 // 3. what the rest of the group offers once a document exists
 await p.goto(BASE+'/admin-companies-governance.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 out.steps.governance=await p.evaluate(()=>{
   const root=document.getElementById('cmp-page-root');
   return {text:root?root.innerText.replace(/\s+/g,' ').trim().slice(0,400):null,
     controls:[...document.querySelectorAll('[data-done-task],[data-approve-agr],#risk-recompute')].length,
     recompute:[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>/حساب|recompute/i.test(t)).slice(0,3)};
 });
 out.errors=errs.slice();
 out.screenshot='/downloads/company-doc-flow.png';
 await p.goto(BASE+'/admin-companies-branches-docs.html',{waitUntil:'domcontentloaded'}); await sleep(2600);
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

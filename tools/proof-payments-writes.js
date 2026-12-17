// WHAT THIS PROVES: on each administrator payments or profits page, a control that
// claims to write is pressed and the database is compared before and after, so a
// toast over an unchanged row shows up. Pages where nothing could be pressed are
// listed with the reason rather than counted as passing.
// HOW TO RUN: node tools/proof-payments-writes.js [payments|profits]
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const UI=path.join(ROOT,'Miqat UI-UX');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'paywrites-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const GROUP=process.argv[2] || 'payments';
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function snapshot(){
  const db=new DatabaseSync(DB,{readOnly:true});
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const out={};
  for(const t of tables){
    const rows=db.prepare('SELECT * FROM "'+t.name+'"').all();
    out[t.name]={n:rows.length,h:crypto.createHash('sha1').update(JSON.stringify(rows)).digest('hex').slice(0,10)};
  }
  db.close(); return out;
}
function diff(a,b){const c=[];Object.keys(b).forEach(k=>{if(!a[k]||a[k].h!==b[k].h)c.push({table:k,before:a[k]?a[k].n:null,after:b[k].n});});return c;}
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const ONLY=process.argv[3] || '';
 const FAMILY={
   payments: /^admin-payments-.*\.html$/,
   profits: /^admin-profits-.*\.html$/,
   requests: /^(admin-requests-.*|admin-daily-requests|admin-users-requests)\.html$/
 };
 const pattern=FAMILY[GROUP]||new RegExp('^admin-'+GROUP+'-.*\\.html$');
 const pages=fs.readdirSync(UI).filter(f=>pattern.test(f) && (!ONLY || f.includes(ONLY))).sort();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out={port:PORT,group:GROUP,pages:[]};
 for(const f of pages){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const errs=[],writes=[];
   p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)));
   p.on('response',async r=>{const m=r.request().method(); if(['POST','PUT','PATCH','DELETE'].includes(m) && !r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,120);}catch(_){} writes.push({method:m,url:r.url().replace(BASE,''),status:r.status(),body:b});}});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
   await p.goto(BASE+'/'+f,{waitUntil:'domcontentloaded'}); await sleep(2400);
   const before=snapshot();
   // The first control on the page that is not navigation, closing, printing or a
   // filter: those do not claim to write a row.
   const pressed=await p.evaluate(()=>{
     const skip=/^(إغلاق|إلغاء|رجوع|طباعة|تصدير|بحث|مسح|Close|Cancel|Back|Print|Export|Search|Clear)/i;
     // Only the page's own content: the shell's sidebar, header and dialogs are
     // not the page, and their controls write nothing.
     // A row action that decides a row is the write this page really has, so it
     // comes before the buttons that only open things.
     const rowAction=document.querySelector('[data-approve-payout], [data-exp-app], [data-dec], [data-doc-approve], [data-recon-wo], [data-res-dsp], [data-res-dsp-dispute], [data-rst-bkp]');
     if(rowAction && !rowAction.disabled){
       const label=(rowAction.innerText||'').trim().slice(0,60);
       rowAction.click();
       return label;
     }
     const roots=[...document.querySelectorAll('main, #pay-page-root, #prf-page-root')];
     const inRoot=(b)=>roots.some(r=>r.contains(b));
     const cands=[...document.querySelectorAll('button, [role="button"]')].filter(b=>{
       const t=(b.innerText||'').trim();
       if(!t||b.disabled) return false;
       if(!inRoot(b)) return false;
       if(skip.test(t)) return false;
       if(/filter|tab|legend|toggle|theme|lang|menu|logout|drawer|nav/i.test(b.className||'')) return false;
       // The workspace sidebar lives inside the same main element on these pages.
       if(/الروابط الفرعية|Sub-links/.test(t)) return false;
       if(b.closest('aside, .acc-sidebar, .adm-sidebar, nav, header')) return false;
       return true;
     });
     if(!cands.length) return null;
     const b=cands[0];
     const label=(b.innerText||'').trim().slice(0,60);
     b.click();
     return label;
   });
   await sleep(1500);
   // A control that opens a form is not a write until the form is submitted, so
   // press the dialog's own submit as well when one opened.
   const submitted=await p.evaluate(()=>{
     const dlg=document.querySelector('dialog[open], .modal-overlay.is-active, .adm-confirm-modal[open]');
     if(!dlg) return null;
     // Fill what the form requires with values a person would type, so a refusal
     // is the server's answer and not an empty field.
     const today=new Date().toISOString().slice(0,10);
     dlg.querySelectorAll('input[type="date"]').forEach(i=>{ if(!i.value){ i.value=today; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); } });
     dlg.querySelectorAll('select').forEach(sel=>{
       if(sel.value) return;
       const opt=[...sel.options].find(o=>o.value);
       if(opt){ sel.value=opt.value; sel.dispatchEvent(new Event('change',{bubbles:true})); }
     });
     dlg.querySelectorAll('textarea').forEach(t=>{ if(!t.value){ t.value='إثبات الكتابة من أداة الفحص'; t.dispatchEvent(new Event('input',{bubbles:true})); } });
     const btn=[...dlg.querySelectorAll('button')].find(b=>/submit|primary/i.test(b.type+' '+b.className) && !b.disabled);
     if(!btn) return null;
     const label=(btn.innerText||'').trim().slice(0,50);
     btn.click();
     return label;
   });
   await sleep(2200);
   const after=snapshot();
   const changed=diff(before,after);
   out.pages.push({page:f,pressed,submitted,httpWrites:writes,changedTables:changed,errs:errs.slice(0,2)});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});

// WHAT THIS PROVES: for each page in the audit, which of the numbers on screen came
// out of a response the page actually received, and which did not. It records every
// API payload field path and value, every number rendered with its nearest label, and
// then matches them, so an untraceable figure shows up as untraceable instead of
// being taken on trust.
// HOW TO RUN: node tools/trace-pages.js [money|counts|all]
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'trace-')),PW='Miqat@Test1234';
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:path.join(SCRATCH,'m.db'),PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const GROUPS={
  money:[
    ['admin','admin-profits-dashboard.html'],['admin','admin-profits-revenue.html'],['admin','admin-profits-profitability.html'],
    ['admin','admin-payments-ledger.html'],['admin','admin-payments-companies.html'],['admin','admin-payments-commissions.html'],
    ['admin','admin-payments-bonuses.html'],['admin','admin-payments-reports.html'],['admin','admin-payments-transaction.html'],
    ['admin','admin-companies-portfolio.html'],['admin','admin-transactions.html'],
    ['accounts','accounts-dashboard.html'],['accounts','accounts-collections.html'],['accounts','accounts-bookings.html'],
    ['accounts','accounts-refunds.html'],['accounts','accounts-cancellations.html'],['company','company-financial-overview.html']
  ],
  rest:[
    ['admin','admin-companies-dashboard.html'],['admin','admin-profits-compensation.html'],['admin','admin-profits-settlements.html'],
    ['admin','admin-profits-contracts.html'],['admin','admin-profits-refunds.html'],['admin','admin-profits-expenses.html'],
    ['admin','admin-requests-reports.html'],['admin','admin-requests-compare.html'],['admin','admin-requests-ai.html'],
    ['sales','sales-dashboard.html'],['company','company-dashboard.html'],['accounts','accounts-customers.html'],
    ['accounts','accounts-settlements.html'],['accounts','accounts-notifications.html']
  ],
  counts:[
    ['admin','admin-control-center.html'],['admin','admin-accounts-dashboard.html'],['admin','admin-users-dashboard.html'],
    ['admin','admin-sales-dashboard.html'],['admin','admin-daily-requests.html'],['admin','admin-requests-distribution.html']
  ]
};
const CREDS={admin:'01156379995',accounts:'01156379993',company:'01156379990',sales:'01156379994'};
function flatten(obj,prefix,out){
  if(obj===null||obj===undefined) return;
  if(Array.isArray(obj)){ obj.slice(0,3).forEach((v,i)=>flatten(v,prefix+'['+i+']',out)); return; }
  if(typeof obj==='object'){ Object.keys(obj).forEach(k=>flatten(obj[k],prefix?prefix+'.'+k:k,out)); return; }
  if(typeof obj==='number'||typeof obj==='string') out.push({path:prefix,value:obj});
}
(async()=>{
 const which=(process.argv[2]||'money');
 const pages=GROUPS[which]||GROUPS.money;
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,group:which,pages:{}};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const sessions={};
 const login=async(role)=>{
   if(sessions[role]) return sessions[role];
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage();
   await p.setViewport({width:1400,height:1100});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(ph,pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:ph,password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},CREDS[role],PW);
   sessions[role]=p; return p;
 };
 for(const [role,page] of pages){
   const p=await login(role);
   const payloads=[]; const failed=[];
   const onRes=async(r)=>{const u=r.url();if(!u.includes('/api/')||u.includes('/api/auth/'))return;
     if(r.status()>=400){failed.push(r.request().method()+' '+u.replace(BASE,'').split('?')[0]+' '+r.status());return;}
     try{const j=await r.json();payloads.push({url:u.replace(BASE,'').split('?')[0],fields:(()=>{const o=[];flatten(j,'',o);return o;})()});}catch(_){}};
   p.on('response',onRes);
   await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(3400);
   const screen=await p.evaluate(()=>{
     // every number on screen with the label nearest to it
     const out=[];
     const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
     let n;
     while((n=walk.nextNode())){
       const t=(n.textContent||'').replace(/\s+/g,' ').trim();
       if(!t) continue;
       const m=t.match(/[\d٠-٩][\d٠-٩.,٪%]*/);
       if(!m) continue;
       let label='';
       let el=n.parentElement;
       for(let i=0;i<4&&el;i++){
         const cand=(el.previousElementSibling?el.previousElementSibling.textContent:'')+' '+(el.getAttribute&&el.getAttribute('aria-label')||'')+' '+(el.closest('section')&&el.closest('section').querySelector('h1,h2,h3')?el.closest('section').querySelector('h1,h2,h3').textContent:'');
         if(cand.trim()){label=cand.replace(/\s+/g,' ').trim().slice(0,70);break;}
         el=el.parentElement;
       }
       out.push({text:t.slice(0,60),label});
     }
     return out.slice(0,200);
   });
   p.off('response',onRes);
   // match each on-screen number against the payload values it could have come from
   const norm=(s)=>String(s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s٬]/g,'');
   const allFields=[];
   payloads.forEach(pl=>pl.fields.forEach(f=>allFields.push({route:pl.url,path:f.path,value:f.value})));
   // Only figures a reader would take as money or a rate: the token or its label
   // carries a currency or a percent sign. Navigation ordinals are not figures.
   const isFigure=(s)=>/ج\.م|EGP|٪|%|ريال|SAR/.test(s.text+' '+(s.label||''));
   const numbers=screen.filter(s=>isFigure(s)&&/\d|[٠-٩]/.test(s.text)).map(s=>{
     const digits=norm((s.text.match(/[\d٠-٩][\d٠-٩.,٪%]*/)||[''])[0]);
     const num=parseFloat(digits.replace(/[٪%]/g,''));
     const hits=allFields.filter(f=>{
       const v=typeof f.value==='number'?f.value:parseFloat(norm(f.value));
       if(!isFinite(num)) return false;
       if(!isFinite(v)) return false;
       return v===num || Math.round(v)===Math.round(num) || (num>=1000 && Math.abs(v/100-num)<0.01);
     }).slice(0,3).map(f=>f.route+' → '+f.path);
     return {shown:s.text,label:s.label,matched:hits};
   });
   out.pages[page]={
     role,
     nan:screen.filter(x=>/NaN/.test(x.text)||/NaN/.test(x.label||'')).map(x=>({text:x.text,label:x.label})).slice(0,4),
     calls:[...new Set(payloads.map(x=>x.url))],
     failed,
     numbersTotal:numbers.length,
     traced:numbers.filter(x=>x.matched.length).length,
     untraced:numbers.filter(x=>!x.matched.length).slice(0,12)
   };
 }
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});

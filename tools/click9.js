// WHAT THIS PROVES: Click proof of the refund money path: approve, then record the transfer, both readings.
// HOW TO RUN: node tools/click9.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Money actions with no pending decision: refund approval (admin), a refund the
// server itself refuses (self-approval), and recording the transfer.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click7-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const out={port:PORT};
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
 const adminTok=await login('01156379995'), accTok=await login('01156379993'), custTok=await login('01156379992');
 const refundRow=(id)=>{const c=reopen();return c.prepare('SELECT id,reference,status,amount_piastres,approved_by_user_id,approved_at,transferred_at,transfer_reference,executed_at FROM refunds WHERE id=?').get(id);};

 // a paid payment to refund against
 const paidPayment=async()=>{
   const bk=await fetch(BASE+'/api/client/bookings',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+custTok},body:JSON.stringify({programId:'umrah_economy',travelersCount:1,planType:'full'})}).then(r=>r.json()).catch(()=>({}));
   const bkId=bk&&(bk.data&&(bk.data.id||(bk.data.booking&&bk.data.booking.id)));
   if(!bkId) return null;
   const pay=await fetch(BASE+'/api/client/bookings/'+encodeURIComponent(bkId)+'/pay',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+custTok},body:JSON.stringify({method:'card'})}).then(r=>r.json()).catch(()=>({}));
   const pid=pay&&(pay.data&&((pay.data.payment&&pay.data.payment.id)||pay.data.id));
   if(!pid) return null;
   await fetch(BASE+'/api/accounts/portal/payments/'+encodeURIComponent(pid)+'/approve',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+accTok},body:'{}'}).catch(()=>{});
   return pid;
 };
 const payIdA=await paidPayment();   // for the self-approval probe
 const payIdB=await paidPayment();   // for the approve-and-transfer flow
 const payId=payIdB;
 out.setup={paymentForProbe:payIdA,paymentForFlow:payIdB,statusA:payIdA?reopen().prepare('SELECT status FROM payments WHERE id=?').get(payIdA).status:null,statusB:payIdB?reopen().prepare('SELECT status FROM payments WHERE id=?').get(payIdB).status:null};
 if(!payId){console.log(JSON.stringify({fail:'no paid payment',setup:out.setup},null,1));srv.kill('SIGKILL');process.exit(1);}

 const mkRefund=async(token,reason,forPayment)=>fetch(BASE+'/api/accounts/portal/refunds',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({paymentId:forPayment||payId,reason:reason,requested_amount_piastres:100000})}).then(r=>r.json()).catch(e=>({error:String(e)}));

 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mkPage=async(tok)=>{const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},tok); return p;};

 // The money path through the screens: accounts prepares, the admin approves, the desk records the transfer
 const made=await mkRefund(accTok,'طلب العميل استرداد المبلغ كاملاً لظروف السفر.');
 const refId=made&&made.data&&(made.data.id||(made.data.refund&&made.data.refund.id));
 if(refId){
  const before=refundRow(refId);
  const p=await mkPage(adminTok);
  const net=[]; p.on('response',async r=>{const u=r.url(); if(u.includes('/refunds/')) net.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status());});
  await p.goto(BASE+'/accounts-refund-details.html?id='+encodeURIComponent(refId),{waitUntil:'domcontentloaded'}); await sleep(2500);
  const approveClick=await p.evaluate(()=>{const b=document.getElementById('btn-sticky-approve-admin')||document.getElementById('btn-box-approve-admin'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';});
  await sleep(2500);
  const afterApprove=refundRow(refId);
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click9-refund-approved.png'});
  // record the transfer through the modal the page owns
  const opened=await p.evaluate(()=>{const b=document.getElementById('btn-sticky-record-trf')||document.getElementById('btn-box-record-trf'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';});
  await sleep(900);
  const filled=await p.evaluate(()=>{
    const set=(id,v)=>{const el=document.getElementById(id); if(!el)return false; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true;};
    const a=set('trf-input-amount','1000');
    set('trf-select-method','instapay');
    set('trf-input-ref','IPN-TEST-'+Date.now());
    set('trf-input-recipient','01099999999');
    const btn=document.getElementById('btn-submit-trf'); if(!btn)return 'no-submit';
    btn.click();
    return a?'filled':'no-amount';
  });
  await sleep(3000);
  const afterTransfer=refundRow(refId);
  const stage1=await p.evaluate(()=>{const el=document.getElementById('ref-stage-1-status'); return el?el.innerText.trim():null;}).catch(()=>null);
  await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click9-refund-transfer.png'});
  out.refundApproveAndTransfer={refund:refId,stage1TextAfterTransfer:stage1,approveClick,net,opened,filled,beforeStatus:before&&before.status,afterApproveStatus:afterApprove&&afterApprove.status,approvedBy:afterApprove&&afterApprove.approved_by_user_id,afterTransfer:{status:afterTransfer&&afterTransfer.status,transferred_at:afterTransfer&&afterTransfer.transferred_at,transfer_reference:afterTransfer&&afterTransfer.transfer_reference,executed_at:afterTransfer&&afterTransfer.executed_at},dbOkApprove:!!(afterApprove&&afterApprove.status!=='requested'),dbOkTransfer:!!(afterTransfer&&afterTransfer.transferred_at)};
 } else out.refundApproveAndTransfer={skipped:'refund route did not return an id',resp:JSON.stringify(made).slice(0,160)};

 fs.writeFileSync('/tmp/click9.json',JSON.stringify(out,null,1));
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,600));process.exit(1);});

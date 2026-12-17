// WHAT THIS PROVES: the settlement chain runs in order on one booking, and where it
// breaks it says so at the step that broke rather than at the end.
//   customer books and pays in full
//   administrator closes the booking            POST /api/admin/bookings/:id/complete
//   accounts employee creates the settlement    POST /api/accounts/portal/settlements
//   employee submits it                         POST .../settlements/:id/submit
//   administrator approves it                   POST .../settlements/:id/approve
//   administrator executes it                   POST .../settlements/:id/execute
// HOW TO RUN: node tools/proof-settlement-chain.js
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'settle-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,args=[])=>{const db=new DatabaseSync(DB,{readOnly:true});const r=db.prepare(sql).all(...args);db.close();return r;};
const login=async(identifier)=>{
  const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier,password:PW})});
  const j=await r.json(); return j.token||(j.data&&j.data.token);
};
const post=async(url,tok,body)=>{
  const r=await fetch(BASE+url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body||{})});
  let j={}; try{ j=await r.json(); }catch(_){}
  return {status:r.status,error:j.error,code:j.code,data:j.data,booking:j.booking,state:j.state};
};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const steps=[];
 const ctok=await login('01156379992'), atok=await login('01156379993'), dtok=await login('01156379995');
 // 1. book and pay in full
 const bk=await post('/api/client/bookings',ctok,{programId:'umrah_economy',travelersCount:1,paymentOption:'full'});
 const bookingId=(bk.data&&bk.data.id)||(bk.booking&&bk.booking.id);
 const pay=await post('/api/client/bookings/'+bookingId+'/pay',ctok,{});
 const ref=((pay.data||{}).payment||{}).reference;
 if(ref) await post('/api/payments/'+ref+'/process',ctok,{scenario:'success'});
 steps.push({step:'book and pay in full',ok:Boolean(ref),bookingId,payment:ref,booking:q('SELECT status FROM bookings WHERE id=?',[bookingId])[0]});
 // 2. the booking's own contract has to be signed before it can be closed
 const contract=q('SELECT id,status FROM contracts WHERE booking_id=?',[bookingId])[0]||{};
 const sign=await post('/api/admin/contracts/'+encodeURIComponent(contract.id)+'/sign',dtok,{method:'electronic',signature_name:'أحمد محمود الشريف'});
 steps.push({step:'the booking contract is signed',http:sign.status,error:sign.error,contract:q('SELECT status,signature_method FROM contracts WHERE id=?',[contract.id])[0]});
 // 3. close the booking
 const close=await post('/api/admin/bookings/'+bookingId+'/complete',dtok,{reason:'إغلاق بعد إتمام الرحلة'});
 steps.push({step:'administrator closes the booking',http:close.status,error:close.error,bookingState:close.state,booking:q('SELECT status FROM bookings WHERE id=?',[bookingId])[0]});
 // 3b. the accounts employee verifies the payment: the settlement gate counts
 // verified money, so an unverified payment reads as zero paid.
 const verify=await post('/api/accounts/portal/verification/'+encodeURIComponent(ref)+'/confirm',atok,{note:'تأكيد استلام الدفعة'});
 steps.push({step:'accounts employee verifies the payment',http:verify.status,error:verify.error,code:verify.code,row:q('SELECT verification_status,status FROM payments WHERE reference=?',[ref])[0]});
 // 4. the settlement is created
 const create=await post('/api/accounts/portal/settlements',atok,{bookingId});
 const settlementId=(create.data&&create.data.id)||(create.data&&create.data.settlement&&create.data.settlement.id);
 steps.push({step:'accounts employee creates the settlement',http:create.status,error:create.error,code:create.code,settlementId,row:settlementId?q('SELECT status,amount_piastres FROM company_settlements WHERE id=?',[settlementId])[0]:null});
 // 4-6. the steps, in order
 const order=[['employee submits it','submit',atok],['administrator approves it','approve',dtok],['administrator executes it','execute',dtok]];
 for(const [label,action,tok] of order){
   if(!settlementId){ steps.push({step:label,skipped:'no settlement to act on'}); continue; }
   const r=await post('/api/accounts/portal/settlements/'+encodeURIComponent(settlementId)+'/'+action,tok,{});
   steps.push({step:label,http:r.status,error:r.error,code:r.code,row:q('SELECT status FROM company_settlements WHERE id=?',[settlementId])[0]});
 }
 console.log(JSON.stringify({port:PORT,steps,ledger:q('SELECT count(*) c FROM ledger_entries').slice(0,1)},null,1));
 srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});

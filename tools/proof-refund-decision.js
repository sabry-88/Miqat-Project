// WHAT THIS PROVES: a refund travels the whole path on the product's own routes —
// a paid payment, an accounts employee requesting the refund, an administrator
// deciding it — and every step leaves its row behind.
// HOW TO RUN: node tools/proof-refund-decision.js
// Needs no browser: this path has no page of its own yet, so it is pressed at the
// routes the screens post to.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'refund-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const rows=(sql,args=[])=>{const db=new DatabaseSync(DB,{readOnly:true});const r=db.prepare(sql).all(...args);db.close();return r;};
const login=async(identifier)=>{
  const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier,password:PW})});
  const j=await r.json(); return j.token||(j.data&&j.data.token);
};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT};
 // 1. a paid payment, made by the customer through the product's routes
 const ctok=await login('01156379992'); const CH={'content-type':'application/json',authorization:'Bearer '+ctok};
 const bk=await (await fetch(BASE+'/api/client/bookings',{method:'POST',headers:CH,body:JSON.stringify({programId:'umrah_economy',travelersCount:1,paymentOption:'full'})})).json();
 const bkg=(bk.data||bk);
 const payRes=await (await fetch(BASE+'/api/client/bookings/'+bkg.id+'/pay',{method:'POST',headers:CH,body:JSON.stringify({})})).json();
 const ref=((payRes.data||payRes).payment||{}).reference;
 const proc=await (await fetch(BASE+'/api/payments/'+ref+'/process',{method:'POST',headers:CH,body:JSON.stringify({scenario:'success'})})).json();
 out.payment={reference:ref,status:((proc.payment)||{}).status};
 // 2. an accounts employee requests the refund
 const atok=await login('01156379993'); const AH={'content-type':'application/json',authorization:'Bearer '+atok};
 const rq=await fetch(BASE+'/api/accounts/portal/refunds',{method:'POST',headers:AH,body:JSON.stringify({paymentReference:ref,refundType:'full',reason:'طلب العميل إلغاء الرحلة قبل السفر'})});
 const rqBody=await rq.json();
 out.request={status:rq.status,refundId:rqBody&&rqBody.data&&rqBody.data.refund&&rqBody.data.refund.id,refundStatus:rqBody&&rqBody.data&&rqBody.data.refund&&rqBody.data.refund.status,error:rqBody&&rqBody.error};
 const refundId=out.request.refundId;
 // The employee's own attempt to decide it must be refused, and that is evidence too.
 if(refundId){
   const self=await fetch(BASE+'/api/accounts/portal/refunds/'+encodeURIComponent(refundId)+'/decision',{method:'POST',headers:AH,body:JSON.stringify({approved:true})});
   const selfBody=await self.json().catch(()=>({}));
   out.selfDecision={status:self.status,error:selfBody&&selfBody.error};
 }
 // 3. the administrator decides it
 let dec={status:null,body:null};
 // The accounts employee may not decide their own request: the route answers 403.
 // The administrator decides it, which is the second half of the same path.
 const admTok=await login('01156379995'); const DH={'content-type':'application/json',authorization:'Bearer '+admTok};
 if(refundId){
   const d=await fetch(BASE+'/api/accounts/portal/refunds/'+encodeURIComponent(refundId)+'/decision',{method:'POST',headers:DH,body:JSON.stringify({approved:true,note:'موافقة إدارة'})});
   dec={status:d.status,body:await d.json().catch(()=>({}))};
 }
 out.decision={status:dec.status,error:dec.body&&dec.body.error,refundStatus:dec.body&&dec.body.data&&dec.body.data.refund&&dec.body.data.refund.status};
 out.db={refunds:rows('SELECT id,status,amount_piastres,refund_type FROM refunds'),approvals:rows('SELECT id,status,target_type FROM approvals'),activity:rows("SELECT action FROM activity_events WHERE action LIKE 'refund%'")};
 console.log(JSON.stringify(out,null,1));
 srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});

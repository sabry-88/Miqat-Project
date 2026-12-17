const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT='/home/sandbox/Miqat-Project';
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'fo-')); const DB=path.join(SCRATCH,'life.db');
const PORT=String(20000+Math.floor(Math.random()*20000)); const BASE='http://127.0.0.1:'+PORT; const PW='Miqat@Test1234';
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const PAGES=[['admin-profits-compensation.html','01156379995'],['admin-companies-dashboard.html','01156379995'],['admin-payments-reconciliation.html','01156379995'],['sales-company-sync.html','01156379994'],['admin-payments-employee-profile.html','01156379995'],['admin-profits-governance.html','01156379995'],['admin-accounts-dashboard.html','01156379995']];
(async()=>{
  spawnSync(process.execPath,['server/seed-life.js'],{cwd:ROOT,env:ENV});
  const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
  for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok)break}catch(_){}await sleep(250)}
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:1000});
  await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
  await p.type('#loginIdentifier','01156379995'); await p.type('#loginPassword',PW);
  await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}).catch(()=>{}),p.click('#submitBtn')]); await sleep(900);
  const out={};
  for(const [page] of PAGES){
    await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(2400);
    const t=await p.evaluate(()=>{const m=document.querySelector('main')||document.body;return (m.innerText||'').replace(/\s+/g,' ').trim()});
    out[page]=t;
    console.log('\n===== '+page+' ('+t.length+' chars)');
    console.log(t.slice(0,1800));
  }
  fs.writeFileSync('/downloads/focus-candidates.json',JSON.stringify(out,null,1));
  await b.close(); srv.kill('SIGKILL'); process.exit(0);
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1)});

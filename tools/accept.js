// WHAT THIS PROVES: Acceptance pass: loads every page of the front end against an empty (or seeded) database on a random port and records, per page, the top-level blocks and their text, so an invented value or an empty block is visible. Resumes where it stopped, so it can be run repeatedly.
// HOW TO RUN: node tools/accept.js empty    # or: full
//             Screens/results: /tmp/accept-empty.json
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..'), UI=path.join(ROOT,'Miqat UI-UX');
const MODE=process.argv[2]||'empty';       // empty | full
const PORT=String(20000+Math.floor(Math.random()*20000)), BASE='http://127.0.0.1:'+PORT;
const OUT='/tmp/accept-'+MODE+'.json';
const DBNOTE='/tmp/accept-'+MODE+'.dbpath';
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'accept-'+MODE+'-')), PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const log=(m)=>{try{fs.appendFileSync('/tmp/accept-'+MODE+'.log',m+'\n');}catch(e){}};
const BLOCK_FN=`(() => {
  const CARDISH = /(^|[-_ ])(card|panel|widget|tile)([-_ ]|$)|^(sec|card|panel|widget|sum|stats?|metric)-/;
  const EXCLUDE = /(filter|modal|toast|nav|sidebar|drawer|hamburger|overlay|tooltip|form|employee-card|auth-|footer|header|backdrop|picker|calendar-pop|search|tab-|cookie|dev-notice|empty-state|skeleton|icon|cnf-|dialog|toolbar|logout|login|lang|theme|avatar|title|subtitle|btn-|-btn)/i;
  const all = Array.from(document.querySelectorAll('body *')).filter((el) => {
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const id = el.id || ''; const cls = (el.className && el.className.toString) ? el.className.toString() : '';
    return (el.tagName === 'TABLE' || el.tagName === 'CANVAS' || CARDISH.test(cls) || CARDISH.test(id)) && !EXCLUDE.test(id) && !EXCLUDE.test(cls);
  });
  const top = all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
  const seen = {};
  return top.map((el) => {
    const cls = (el.className && el.className.toString) ? el.className.toString().trim().split(/\\s+/)[0] : '';
    let key = el.id ? ('#' + el.id) : (el.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    seen[key] = (seen[key] || 0) + 1; if (!el.id) key = key + '#' + seen[key];
    const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    return { key, text: txt.slice(0, 400), len: txt.length };
  });
})()`;
(async()=>{
  spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
  if(MODE==='empty'){
    const db=new DatabaseSync(DB);
    const keep=/^(users|persons|companies|company_users|programs|trips|offers|staff_profiles|sales_employees|app_settings|ledger_accounts|schema_migrations|sqlite_sequence|permissions|capabilities|ui_visibility|migrations)$/;
    const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name);
    for(const t of tables){ if(keep.test(t))continue; try{ db.prepare('DELETE FROM '+t).run(); }catch(e){} }
    db.close();
  }
  try{fs.writeFileSync(DBNOTE,DB);}catch(e){}
  const fd=fs.openSync(path.join(SCRATCH,'log'),'a');
  const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:['ignore',fd,fd]});
  let up=false;
  for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){up=true;break;}}catch(_){} await sleep(300);}
  if(!up){log('SERVER DID NOT START on '+PORT);process.exit(1);}
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
  const ROLES={admin:'01156379995',accounts:'01156379993',sales:'01156379994',company:'01156379990',customer:'01156379992',newcompany:'01156379991'};
  const ctxs={};
  for(const [role,id] of Object.entries(ROLES)){
    const ctx=await browser.createBrowserContext(); const pg=await ctx.newPage();
    await pg.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
    const r=await pg.evaluate(async(phone,pw)=>{const res=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:pw})});const j=await res.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}return res.status;},id,PW);
    log('LOGIN '+role+' '+r); ctxs[role]=ctx; await pg.close().catch(()=>{});
  }
  const pages=fs.readdirSync(UI).filter(f=>f.endsWith('.html')).sort();
  const done=fs.existsSync(OUT)?JSON.parse(fs.readFileSync(OUT,'utf8')):{};
  const T0=Date.now(); let n=0;
  for(const f of pages){
    if(done[f])continue;
    if(Date.now()-T0>80000){ log('BUDGET STOP at '+f); break; }
    const role=f.startsWith('admin-')?'admin':f.startsWith('accounts-')?'accounts':f.startsWith('sales-')?'sales':f.startsWith('company-')?'company':f.startsWith('new-company')?'newcompany':'customer';
    const page=await ctxs[role].newPage(); await page.setViewport({width:1400,height:950});
    let blocks=null, title='';
    try{
      await page.goto(BASE+'/'+encodeURIComponent(f),{waitUntil:'domcontentloaded',timeout:12000});
      await sleep(900);
      blocks=await page.evaluate(BLOCK_FN);
      title=await page.evaluate(()=>document.title||'');
    }catch(e){ blocks=[]; title='ERR '+e.message.slice(0,60); }
    await page.close().catch(()=>{});
    done[f]={role,title,blocks}; n++;
    fs.writeFileSync(OUT,JSON.stringify(done));
  }
  log('DONE '+MODE+' n='+n+' total='+Object.keys(done).length+'/'+pages.length);
  await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{log('FAILED '+e.stack.slice(0,400));process.exit(1);});

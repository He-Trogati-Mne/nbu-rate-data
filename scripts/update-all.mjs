import {planCollectors,scheduledRetries} from './reserve-common.mjs';
import {REQUESTED_CODES} from './nbu-codes.mjs';
import {writeServiceStatus} from './service-status.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const relaySecret = process.env.CF_JWKS_KEY;
delete process.env.CF_JWKS_KEY;
const root = 'data', reportFile = `${root}/update-status.json`;
const diagnostic = process.argv.includes('--diagnostics');
const forceHistory = process.argv.includes('--history');
const forceDirectory = process.argv.includes('--refresh-directory') || process.env.NBU_REFRESH_DIRECTORY === '1';
const directoryInterval = 7 * 86400000;
const started = new Date().toISOString(), today = started.slice(0,10);
const archive = process.env.NBU_ARCHIVE_IMPORT || 'none';
const report = { checkedAt: started, runId: process.env.GITHUB_RUN_ID || null, mode: diagnostic?'diagnostics':'update', stages: {}, historyProtection: [], sources: {} };
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const dayKey = /^\d{4}-\d{2}-\d{2}$/;
const valid = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const own = (o,k) => Object.hasOwn(o,k);
async function read(file) { return JSON.parse(await fs.readFile(file,'utf8')); }
async function maybe(file) { try {return await read(file);} catch(e) {if(e.code==='ENOENT')return null; throw e;} }
async function save(file,value) {await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file+'.guard-tmp',JSON.stringify(value));await fs.rename(file+'.guard-tmp',file);}
async function files(dir) {
  const result=[];
  for(const ent of await fs.readdir(dir,{withFileTypes:true})) {
    const p=path.join(dir,ent.name);
    if(ent.isDirectory()) result.push(...await files(p));
    else if(ent.isFile()&&p.endsWith('.json')) result.push(p);
  }
  return result;
}
function historyMap(old,next,{lockPast=false}={}) {
  if(!obj(old)||!obj(next))throw Error('History map missing or invalid');
  let restored=0;
  for(const [d,v] of Object.entries(old)) {
    if(!own(next,d)||next[d]==null||(!valid(next[d])&&valid(v))) {next[d]=v;restored++;continue;}
    if(obj(v)) {
      if(!obj(next[d])) {next[d]=v;restored++;continue;}
      for(const [k,val] of Object.entries(v)) {
        if(!own(next[d],k)||(next[d][k]==null&&val!=null)||(valid(val)&&!valid(next[d][k]))||(lockPast&&dayKey.test(d)&&d<today&&next[d][k]!==val)) {next[d][k]=val;restored++;}
      }
    } else if(lockPast&&dayKey.test(d)&&d<today&&next[d]!==v) {next[d]=v;restored++;}
  }
  return restored;
}
function protect(file,old,next) {
  if(Array.isArray(old)){if(!Array.isArray(next)||(old.length&&!next.length))throw Error('Invalid array snapshot');return 0;}
  if(!obj(old)||!obj(next))throw Error('JSON object expected');
  if(file==='data/nbu-history.json') {
    if(old.formatVersion!==next.formatVersion)throw Error('NBU history format changed; manual migration required');
    return historyMap(old.data,next.data,{lockPast:true});
  }
  if(file==='data/crypto.json') {
    if(!Array.isArray(old.data?.coins)||!Array.isArray(next.data?.coins))throw Error('Invalid coin list');
    let n=0;const byId=new Map(next.data.coins.map(c=>[c.id,c]));
    for(const coin of old.data.coins){
      const c=byId.get(coin.id);
      if(!c){next.data.coins.push(coin);n++;continue;}
      for(const k of ['history','historySources'])if(obj(coin[k])){if(!obj(c[k])){c[k]={};}n+=historyMap(coin[k],c[k],{lockPast:true});}
    }
    return n;
  }
  if(file==='data/stocks.json') {
    if(!obj(old.data)||!obj(next.data))throw Error('Invalid stock list');
    let n=0;
    for(const [id,stock] of Object.entries(old.data)){
      if(!obj(next.data[id])){next.data[id]=stock;n++;continue;}
      if(stock.currency&&next.data[id].currency!==stock.currency)throw Error(`Currency changed: ${id}`);
      if(obj(stock.history)){if(!obj(next.data[id].history))next.data[id].history={};n+=historyMap(stock.history,next.data[id].history,{lockPast:true});}
    }
    return n;
  }
  if(/^data\/(crypto-history|stocks-history)\//.test(file)) {
    for(const k of ['symbol','base','quote','currency','interval'])if(old[k]&&next[k]!==old[k])throw Error(`Archive metadata changed: ${k}`);
    return historyMap(old.data,next.data,{lockPast:file.startsWith('data/crypto-history/')});
  }
  if(own(old,'data')) {
    if(Array.isArray(old.data)&&old.data.length&&(!Array.isArray(next.data)||!next.data.length))throw Error('Empty snapshot');
    if(obj(old.data)&&Object.keys(old.data).length&&(!obj(next.data)||!Object.keys(next.data).length))throw Error('Empty snapshot');
  }
  return 0;
}
async function stage(name,script,env={},minutes=5,args=[]){
  const begin=Date.now();console.log(`\n=== ${name} ===`);
  const childEnv={...process.env};
  delete childEnv.ACTIONS_ID_TOKEN_REQUEST_URL;
  delete childEnv.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  for(const k of ['NBU_FETCH_MODE','NBU_BANK_IDS','NBU_BANK_STATUS_FILE','NBU_CRYPTO_PROVIDERS','NBU_CRYPTO_BACKFILL_PAGES'])delete childEnv[k];Object.assign(childEnv,env);
  const result=await new Promise(resolve=>{
    const child=spawn(script.endsWith('.py')?(process.env.NBU_PYTHON || (process.platform==='win32'?'python':'python3')):process.execPath,[`scripts/${script}`,...args],{env:childEnv,stdio:'inherit',detached:process.platform!=='win32'});
    let timedOut=false;const timer=setTimeout(()=>{timedOut=true;try{if(process.platform!=='win32')process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}},minutes*60000);
    child.once('error',e=>{clearTimeout(timer);resolve({status:'error',error:e.message});});
    child.once('close',(code,signal)=>{clearTimeout(timer);resolve({status:timedOut?'timeout':code===0?'finished':'error',exitCode:code,signal});});
  });
  report.stages[name]={...result,seconds:Math.round((Date.now()-begin)/1000)};
}
async function guard(before){
  for(const [file,bytes] of before){
    try{
      const old=JSON.parse(bytes),next=await read(file);
      const n=protect(file,old,next);
      if(n){await save(file,next);report.historyProtection.push({file,action:'restored_entries',count:n});}
    }catch(e){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);report.historyProtection.push({file,action:'restored_file',reason:e.message});}
  }
  for(const file of await files(root))if(!before.has(file)){
    try{const v=await read(file);if(!obj(v)&&!Array.isArray(v))throw Error('Invalid JSON root');}catch(e){await fs.unlink(file);report.historyProtection.push({file,action:'removed_invalid_new_file',reason:e.message});}
  }
}
function category(reason=''){
  if(/\b429\b|rate.limit/i.test(reason))return 'rate_limit';
  if(/\b(401|403)\b|access restricted/i.test(reason))return 'access_restricted';
  if(/\b(404|410)\b/.test(reason))return 'endpoint_missing';
  if(/timeout|timed out|aborted|ETIMEDOUT/i.test(reason))return 'timeout';
  if(/ENOTFOUND|EAI_AGAIN|DNS/i.test(reason))return 'dns';
  if(/certificate|TLS|SSL/i.test(reason))return 'tls';
  if(/не знайдено|відсутні|wrong response|invalid|no valid|no fresh/i.test(reason))return 'missing_or_invalid_data';
  return 'other_or_unknown';
}
async function collectReports(){
  for(const id of ['core-status','bank-fetch-status','crypto-quotes-status','crypto-history-status','stocks-status','bank-health','bank-fallback-status','bank-reserve-status','exchanger-catalog-status','banks-registry','bank-registry-status','kuna-status','cities-status']){
    const value=await maybe(`${root}/${id}.json`);
    if(!value){report.sources[id]={missing:true};continue;}
    const current=typeof value.checkedAt==='string'&&Date.parse(value.checkedAt)>=Date.parse(started)&&(!value.runId||value.runId===report.runId);
    report.sources[id]={current,value};
    if(id==='bank-fetch-status')report.bankIssues=Object.entries(value.banks||{}).filter(([,v])=>v.status!=='updated').map(([bank,v])=>({bank,category:category(v.reason),reason:v.reason,previousUpdatedAt:v.previousUpdatedAt,previousSource:v.previousSource,legacyAggregator:/minfin\.com\.ua|finance\.ua/i.test(v.previousSource||''),fallback:v.fallback||null,current}));
  }
}
async function repairNbuRecent(){
  const file='data/nbu-history.json', h=await read(file), nbu=await read('data/nbu.json');
  if(h.formatVersion!==2||!obj(h.data)||!Array.isArray(nbu.data))throw Error('Unexpected NBU history schema');
  const codes=nbu.data.filter(v=>/^[A-Z]{3}$/.test(v.cc)&&valid(v.rate)).map(v=>v.cc);
  const end=new Date(today+'T00:00:00Z');let added=0;const failures=[];
  for(let i=0;i<7;i++){
    const d=new Date(+end-i*86400000).toISOString().slice(0,10);if(codes.every(c=>valid(h.data[d]?.[c])))continue;
    try{const u='https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date='+d.replaceAll('-','')+'&json';const r=await fetch(u,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);const rows=await r.json();if(!Array.isArray(rows))throw Error('Expected NBU list');const label=d.split('-').reverse().join('.');for(const v of rows){if(v.exchangedate!==label||!codes.includes(v.cc)||!valid(v.rate)||valid(h.data[d]?.[v.cc]))continue;const val=v.rate;if(!valid(val))continue;(h.data[d]??={})[v.cc]=val;added++;}}
    catch(e){failures.push({date:d,error:e.message});}
  }
  if(added){h.updatedAt=new Date().toISOString();await save(file,h);}
  return {added,failures};
}
function directoryDecision(index, previousAttempt, force=forceDirectory) {
  if(force) return 'run';
  const stamp=Date.parse(index?.updatedAt || '');
  if(index?.complete===true && Number.isFinite(stamp) && stamp<=Date.parse(started) && Date.parse(started)-stamp<directoryInterval) return 'weekly_success_already_recorded';
  if(previousAttempt===today) return 'daily_attempt_already_recorded';
  return 'run';
}
async function updateDirectory(before) {
  const prefix='data/settlements/';
  const index=await maybe(prefix+'index.json');
  const decision=directoryDecision(index,report.dailyAttempts.settlements);
  if(decision!=='run'){report.stages.settlements={status:decision};return;}
  report.dailyAttempts.settlements=today;
  const args=process.env.NBU_CATALOG_URL?['--url',process.env.NBU_CATALOG_URL]:[];
  await stage('settlements','import-settlements.py',{},5,args);
  if(report.stages.settlements.status==='finished')return;
  for(const [file,bytes] of before)if(file.startsWith(prefix)){
    await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);
  }
  try{for(const file of await files(prefix))if(!before.has(file))await fs.unlink(file);}
  catch(e){if(e.code!=='ENOENT')throw e;}
}
async function main(){
  const previous=await maybe(reportFile);
  report.dailyAttempts={...(previous?.dailyAttempts||{})};
  const before=new Map();for(const f of await files(root)){const bytes=await fs.readFile(f);JSON.parse(bytes);before.set(f,bytes);}
  try{
    if(!diagnostic){
      await stage('cities','fetch-cities.py',{},7);
      if(report.stages.cities.status==='finished')await stage('city_unex','city-unex.mjs',{},3);
      await updateDirectory(before);
    }
    await stage('core','fetch-core.mjs',{},3);
    const anchors=await maybe('data/nbu.json');
    const rateAge=Date.now()-Date.parse(anchors?.updatedAt);
    const remote = !diagnostic && rateAge>=0 && rateAge<=5*86400000 && Array.isArray(anchors?.data)
      ? await planCollectors() : [];
    report.renderBanks=remote;
    if(remote.length)console.log('Render collector:',remote.join(', '));
    await stage('banks','fetch.js',{NBU_FETCH_MODE:'banks',NBU_RENDER_BANKS:remote.join(',')},9);
    if(report.stages.banks.status==='finished')await stage('bank_fallbacks','bank-fallbacks.mjs',{NBU_UPDATE_STARTED:started},8);
    if(!diagnostic && (remote.length || process.env.NBU_REMOTE_RESERVE==='1')){
      const local = await maybe('data/bank-fetch-status.json');
      const retry = scheduledRetries(local?.banks,process.env.RESERVE_BANK_IDS);
      report.renderRetries=retry;
      const scheduled=[...new Set([...remote,...retry])];
      if(report.stages.banks.status==='finished'&&report.stages.bank_fallbacks?.status==='finished')await stage('bank_reserve','reserve-merge.mjs',{
        NBU_UPDATE_STARTED:started,
        RESERVE_BANK_IDS:process.env.NBU_REMOTE_RESERVE==='1' ? process.env.RESERVE_BANK_IDS||'' : scheduled.join(',')
      },15);
      else report.stages.bank_reserve={status:'skipped',reason:'Primary bank stages did not finish'};
    }
    if(!diagnostic && process.env.GITHUB_ACTIONS === 'true' &&
       report.stages.banks?.status === 'finished' && report.stages.bank_fallbacks?.status === 'finished'){
      const begin=Date.now();
      let result='ERROR';
      try {
        const {cloudflareReserve}=await import('./cloudflare-reserve.mjs');
        result=await cloudflareReserve(started,{...process.env, CF_JWKS_KEY:relaySecret});
      } catch { /* Do not print request URLs or bearer credentials. */ }
      report.stages.bank_cloudflare={status:result==='UPDATED'?'finished':
        /^(SKIPPED_|ALREADY_UPDATED)/.test(result)?'skipped':'error',result,seconds:Math.round((Date.now()-begin)/1000)};
      console.log('Cloudflare / komin:',result);
    }
    if(!diagnostic&&process.env.NBU_EXCHANGER_CATALOG==='1')await stage('exchanger_catalog','exchanger-catalog.mjs',{},35);
    await stage('stocks','fetch-stocks.mjs',{NBU_STOCK_BACKFILL:process.env.NBU_STOCK_BACKFILL==='1'?'1':'0'},6);
    await stage('extras_and_nbu_history','fetch.js',{NBU_FETCH_MODE:'extras'},5);
    try{report.nbuRecentRepair=await repairNbuRecent();}catch(e){report.nbuRecentRepair={error:e.message};}
    if(!diagnostic&&(forceHistory||process.env.NBU_REMOTE_RESERVE==='1'||report.dailyAttempts.nbuCurrency!==today)){
      const status=await maybe('data/nbu-currency-history-status.json');
      const h=await maybe('data/nbu-history.json');
      const known=new Set(Object.values(h?.data||{}).flatMap(v=>Object.keys(v)));
      const missing=REQUESTED_CODES.filter(c=>{const r=status?.results?.[c];return forceHistory || !(r?.status==='ok'&&known.has(c)) && !(r?.status==='no_data'&&Date.now()-Date.parse(r.checkedAt||status.checkedAt)<30*86400000);});
      report.dailyAttempts.nbuCurrency=today;
      if(missing.length)await stage('nbu_currency_backfill','backfill-missing-nbu.mjs',{NBU_MISSING_CODES:missing.join(',')},9);
      else report.stages.nbu_currency_backfill={status:'already_completed'};
    }
    if(forceHistory||diagnostic||report.dailyAttempts.crypto!==today){
      await stage('crypto_history','fetch-crypto-history.mjs',{NBU_CRYPTO_BACKFILL_PAGES:forceHistory?'2':'1'},8);
      const h=await maybe('data/crypto-history-status.json');
      if(report.stages.crypto_history.status==='finished'&&h&&Date.parse(h.checkedAt)>=Date.parse(started)&&h.updated===h.total)report.dailyAttempts.crypto=today;
    }else report.stages.crypto_history={status:'daily_success_already_recorded'};
    if(forceHistory||diagnostic||report.dailyAttempts.registry!==today){
      await stage('bank_registry','bank-registry.mjs',{},2);
      if(report.stages.bank_registry.status==='finished')report.dailyAttempts.registry=today;
    }else report.stages.bank_registry={status:'daily_success_already_recorded'};
    if(!diagnostic&&['all','kraken','binance'].includes(archive)){
      if(archive!=='binance')await stage('kraken_archive','import-crypto-archives.py',{},20,['--kraken-remote']);
      if(archive!=='kraken')await stage('binance_archive','import-crypto-archives.py',{},40,['--binance-all']);
      await stage('archive_coverage','crypto-history-coverage.py',{},2);
    }
    await stage('bank_health','bank-health.mjs',{},1);
  }finally{await guard(before);}
  const bankIds=[...new Set(['privat','mono',...Object.keys((await maybe('data/bank-fetch-status.json'))?.banks||{}),...Object.keys((await maybe('data/bank-files.json'))?.known||{})])];
  const available=[];for(const id of bankIds){if(!/^[a-z0-9-]+$/.test(id))continue;const b=await maybe(`data/${id}.json`);if(b?.data&&b.updatedAt)available.push(id);}
  await save('data/bank-files.json',{schemaVersion:1,checkedAt:new Date().toISOString(),files:available.sort(),known:Object.fromEntries(bankIds.map(id=>[id,true]))});
  await collectReports();
  if(diagnostic){await stage('bank_browser_diagnostics','bank-diagnostics.mjs',{BANK_IDS:process.env.BANK_IDS||'all'},48);await save('diagnostics/update-report.json',report);}
  else {await save(reportFile,report);await writeServiceStatus(report);}
  const lines=['## NBU Rate — звіт',`- Режим: ${report.mode}`, ...Object.entries(report.stages).map(([k,v])=>`- ${k}: ${v.status}${v.seconds===undefined?'':` (${v.seconds}s)`}`),'','### Джерела'];
  for(const [id,r] of Object.entries(report.sources)){
    if(r.missing){lines.push(`- ${id}: відсутній звіт`);continue;}
    const v=r.value;lines.push(`- ${id}: ${r.current?'поточна перевірка':'попередній звіт'}${Number.isFinite(v.updated)?` ${v.updated}${Number.isFinite(v.total)?'/'+v.total:''}`:''}${Array.isArray(v.failures)?` — ${v.failures.length} помилок`:''}`);
  }
  lines.push('','### Банки — помилки (див. час звіту)');for(const b of report.bankIssues||[])lines.push(`- ${b.bank}: ${b.category} — ${String(b.reason||'unknown').replace(/\n/g,' ')}`);
  lines.push('','### Резервні парсери');
  for(const [id,b] of Object.entries(report.sources['bank-fallback-status']?.value?.banks||{}))lines.push(`- ${id}: ${b.status} — ${b.attempts?.map(a=>`${a.url}: ${a.http??''} ${a.status}${a.reason?' '+a.reason:''}`).join('; ')||b.reason||''}`);
  const stocks=report.sources['stocks-status']?.value;if(stocks)lines.push('',`### Акції: нові ${stocks.updated}, без змін ${stocks.unchanged??0}, старі джерела ${stocks.older??0}, помилки ${Object.keys(stocks.errors||{}).length}`);
  if(report.stages.bank_cloudflare)lines.push('', 'Cloudflare / komin: '+report.stages.bank_cloudflare.result);
  const reserve=report.sources['bank-reserve-status'];
  if(report.stages.bank_reserve&&reserve?.current)lines.push('',`### Render: оновлено ${reserve.value.updated??0} банків`);
  const exchangers=report.sources['exchanger-catalog-status'];
  if(report.stages.exchanger_catalog&&exchangers?.current)lines.push('',`### Каталог обмінників: ${exchangers.value.discovered??0} спостережень, ${exchangers.value.saved??0} адрес`);
  const cityStatus=report.sources['cities-status']?.value;
  if(cityStatus){lines.push('',`### Міста: котирувань ${cityStatus.quoteRows??0}, населених пунктів ${cityStatus.settlements??0}, помилок джерел ${cityStatus.failed??0}`);for(const [id,s] of Object.entries(cityStatus.sources||{}))lines.push(`- ${id}: ${s.status}${s.reason?' — '+s.reason:''}${s.rows!=null?' · '+s.rows+' котирувань':''}`);}
  const directory=await maybe('data/settlements/index.json');
  if(directory)lines.push('',`### КАТОТТГ: ${directory.total??0} населених пунктів; оновлено ${directory.updatedAt??'—'}`);
  if(report.nbuRecentRepair)lines.push('',`### НБУ: доповнення останніх 7 днів — ${JSON.stringify(report.nbuRecentRepair)}`);
  lines.push('','### Захист історії',`- Відновлень: ${report.historyProtection.length}`);
  for(const h of report.historyProtection)lines.push(`- ${h.file}: ${h.action}${h.count==null?'':` (${h.count})`}${h.reason?' — '+h.reason:''}`);
  const summary=lines.join('\n')+'\n';console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,summary);
}
if(process.argv.includes('--self-test')){
  const old={formatVersion:2,data:{'2003-01-01':{USD:5,EUR:6}}}, next={formatVersion:2,data:{'2003-01-01':{USD:0},[today]:{USD:45}}};
  if(protect('data/nbu-history.json',old,next)!==2||next.data['2003-01-01'].USD!==5||next.data['2003-01-01'].EUR!==6||next.data[today].USD!==45)throw Error('NBU self-test failed');
  const crypto={data:{coins:[{id:'btc',history:{'2020-01-01':10}},{id:'eth',history:{'2020-01-01':1}}]}}, fresh={data:{coins:[{id:'btc',history:{[today]:20}}]}};
  if(protect('data/crypto.json',crypto,fresh)!==2||fresh.data.coins.length!==2||fresh.data.coins[0].history['2020-01-01']!==10)throw Error('Crypto self-test failed');
  if(directoryDecision(null,undefined,false)!=='run'||directoryDecision(null,today,false)!=='daily_attempt_already_recorded'||directoryDecision({complete:true,updatedAt:started},undefined,false)!=='weekly_success_already_recorded'||directoryDecision({complete:true,updatedAt:started},today,true)!=='run'||directoryDecision({complete:true,updatedAt:new Date(Date.parse(started)-directoryInterval-1000).toISOString()},undefined,false)!=='run')throw Error('Directory schedule self-test failed');
  console.log('History protection and directory schedule self-tests passed');
}else await main();

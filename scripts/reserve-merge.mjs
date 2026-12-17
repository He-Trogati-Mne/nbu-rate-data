import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {eligible,validate,read,save} from './reserve-common.mjs';
const reportPath='data/bank-fetch-status.json';
async function requestBank(endpoint,key,id,nbu,deadline,entry) {
 const body=JSON.stringify({id,nbu,requestId:randomUUID()});
 for(let n=1;n<=2;n++){
  const left=deadline-Date.now();
  if(left<=0)throw Error('Час збору вичерпано');
  entry.attempts=n;
  const r=await fetch(new URL('/v1/bank',endpoint),{
   method:'POST',redirect:'error',
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body,signal:AbortSignal.timeout(Math.min(190000,left))
  });
  if(r.ok)return r.json();
  if(n===2 || ![502,503,504].includes(r.status))throw Error('Reserve HTTP '+r.status);
  await r.body?.cancel();
  const seconds=Number(r.headers.get('retry-after')) || 4;
  if(seconds>30 || seconds*1000>=deadline-Date.now())throw Error('Reserve HTTP '+r.status);
  await delay(Math.max(2,seconds)*1000);
 }
}

async function main(){
 const original=await read(reportPath),nbu=await read('data/nbu.json');
 const report={checkedAt:new Date().toISOString(),runId:process.env.GITHUB_RUN_ID||null,updated:0,banks:{}};
 const url=process.env.RESERVE_API_URL,key=process.env.RESERVE_API_KEY;
 if(!url||!key||key.length<32){report.status='not_configured';await save('data/bank-reserve-status.json',report);throw Error('Configure RESERVE_API_URL and RESERVE_API_KEY (at least 32 characters) in GitHub Actions');}
 const endpoint=new URL(url);if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('RESERVE_API_URL must be an HTTPS origin');
 if(!Array.isArray(nbu.data)||!Number.isFinite(Date.parse(nbu.updatedAt))||Date.now()-Date.parse(nbu.updatedAt)>5*86400000)throw Error('NBU anchors are stale; run the primary update first');
 const filter=(process.env.RESERVE_BANK_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(process.env.NBU_UPDATE_STARTED&&Date.parse(original.checkedAt)<Date.parse(process.env.NBU_UPDATE_STARTED))throw Error('Primary report is not current');
 const start=Date.parse(process.env.NBU_UPDATE_STARTED);
 const deadline=Date.now()+13*60000;
 const tasks=Object.entries(original.banks).sort(([,a],[,b])=>Number(b.collector==='render')-Number(a.collector==='render'));
 for(const [id,v] of tasks){
  if(v.status==='updated'||filter.length&&!filter.includes(id))continue;
  const entry=report.banks[id]={status:'skipped',reason:'restricted or no approved source'};if(!eligible(id,v))continue;
  try{
   if(Date.now()>=deadline)throw Error('Час збору вичерпано');
   const result=await requestBank(endpoint,key,id,nbu,deadline,entry);
   if(result.id!==id)throw Error('Unexpected bank ID');
   const old=await read('data/'+id+'.json').catch(e=>{if(e.code==='ENOENT')return null;throw e;});const err=validate(id,result,old,nbu);if(err)throw Error(result.status?.status==='updated'?err:result.status?.reason||err);
   if(Number.isFinite(start)&&Date.parse(result.payload.updatedAt)<start)throw Error('Snapshot predates this run');
   await save('data/'+id+'.json',{...result.payload,sourceUrl:result.status.source,via:'reserve-render',parserVia:result.payload.via});
   original.banks[id]={...result.status,via:'reserve-render',...(v.collector==='render'?{collector:'render'}:{primaryReason:v.reason,localFallback:v.fallback||null})};Object.assign(entry,{status:'updated',source:result.status.source,reason:null});report.updated++;
  }catch(e){Object.assign(entry,{status:'not_updated',reason:String(e.message).slice(0,400)});original.banks[id].reserve={...entry,checkedAt:new Date().toISOString()};
   if(v.collector==='render')original.banks[id].reason=entry.reason;}
  console.log('reserve:',id,entry.status,entry.reason||'');
  original.updated=Object.values(original.banks).filter(x=>x.status==='updated').length;original.refreshed=original.updated;original.notUpdated=original.total-original.updated;original.reserveUpdated=report.updated;original.errors=Object.fromEntries(Object.entries(original.banks).filter(([,x])=>x.status!=='updated').map(([id,x])=>[id,x.reason]));await save(reportPath,original);await save('data/bank-reserve-status.json',report);
 }
 report.status='finished';await save('data/bank-reserve-status.json',report);
}
if(process.argv.includes('--self-test')){const nbu={data:[{cc:'USD',rate:45},{cc:'EUR',rate:50}]};const result={status:{status:'updated',source:'https://sky.bank/'},payload:{source:'sky.bank',updatedAt:new Date().toISOString(),data:{USD:{buy:44,sell:45},EUR:{buy:49,sell:50}}}};assert.equal(validate('sky',result,null,nbu),null);assert.ok(validate('sky',result,{data:{GBP:{}}},nbu));assert.ok(validate('sky',{...result,status:{...result.status,source:'https://example.com/'}},null,nbu));assert.equal(eligible('sky',{status:'not_updated',reason:'fetch failed'}),true);assert.equal(eligible('sky',{status:'not_updated',reason:'robots.txt HTTP 403'}),false);assert.equal(eligible('sky',{status:'not_updated',fallback:{attempts:[{http:429}]}}),false);console.log('Reserve merge tests passed');}else await main();

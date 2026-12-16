import fs from 'node:fs/promises';
import {REQUESTED_CODES} from './nbu-codes.mjs';
const allowed=REQUESTED_CODES;
const codes=process.env.NBU_MISSING_CODES?allowed.filter(c=>process.env.NBU_MISSING_CODES.split(',').includes(c)):allowed;
const file='data/nbu-history.json';
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
export function merge(history,code,rows,end){
 if(!Array.isArray(rows))throw Error('Expected array');let added=0,accepted=0;
 for(const row of rows){
  if(row.cc!==code)continue;
  const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(row.exchangedate||'');if(!m)continue;
  const d=`${m[3]}-${m[2]}-${m[1]}`;const stamp=Date.parse(d+'T00:00:00Z');
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==d||d<'2003-01-01'||d>end)continue;
  const r=valid(row.rate_per_unit)?row.rate_per_unit:valid(row.rate)&&valid(row.units)?row.rate/row.units:null;
  if(!valid(r))continue;accepted++;if(valid(history[d]?.[code]))continue;
  (history[d]??={})[code]=r;added++;
 }return {added,accepted};
}
if(process.argv.includes('--self-test')){
 const h={'2025-01-01':{USD:42,VND:0.002}};
 const rows=[{cc:'VND',exchangedate:'01.01.2025',rate:2,units:1000},{cc:'VND',exchangedate:'02.01.2025',rate:1.7347,units:1000},{cc:'USD',exchangedate:'03.01.2025',rate:42,units:1},{cc:'VND',exchangedate:'31.02.2025',rate:2,units:1000}];
 const r=merge(h,'VND',rows,'2026-12-14');if(r.added!==1||h['2025-01-01'].USD!==42||h['2025-01-02'].VND!==1.7347/1000||Object.keys(h).length!==2)throw Error('self-test failed');console.log('self-test passed');
}else{
 const h=JSON.parse(await fs.readFile(file,'utf8'));if(h.formatVersion!==2||!h.data||Array.isArray(h.data)||typeof h.data!=='object')throw Error('Unexpected history format');
 const end=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let added=0;const results={};try{Object.assign(results,JSON.parse(await fs.readFile('data/nbu-currency-history-status.json','utf8')).results||{});}catch{}
 async function load(code){try{
  const url=new URL('https://bank.gov.ua/NBU_Exchange/exchange_site');for(const [k,v] of Object.entries({start:'20030101',end:end.replaceAll('-',''),valcode:code.toLowerCase(),sort:'exchangedate',order:'asc'}))url.searchParams.set(k,v);url.search+='&json';
  const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{Accept:'application/json','User-Agent':'NBU-Rate-Dataset/1.0'}});if(!r.ok)throw Error('HTTP '+r.status);
  const result=merge(h.data,code,await r.json(),end);added+=result.added;results[code]={...result,status:result.accepted?'ok':'no_data',checkedAt:new Date().toISOString()};
 }catch(e){results[code]={status:'error',reason:e.message,checkedAt:new Date().toISOString()};}console.log(code,results[code]);}
 for(let i=0;i<codes.length;i+=4){await Promise.all(codes.slice(i,i+4).map(load));await new Promise(r=>setTimeout(r,750));}
 if(added){h.updatedAt=new Date().toISOString();await fs.writeFile(file+'.tmp',JSON.stringify(h));await fs.rename(file+'.tmp',file);}
 await fs.writeFile('data/nbu-currency-history-status.json',JSON.stringify({checkedAt:new Date().toISOString(),added,results},null,2));
 if(codes.some(c=>results[c]?.status==='error'))process.exitCode=1;
}

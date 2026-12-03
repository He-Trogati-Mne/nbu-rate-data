import fs from 'node:fs/promises';
const url='https://bank.gov.ua/NBU_BankInfo/get_data_branch?json';
async function load(u){const r=await fetch(u,{signal:AbortSignal.timeout(25000),headers:{Accept:'application/json','User-Agent':'NBU-Rate-Dataset/1.0'}});if(!r.ok)throw Error(`NBU directory HTTP ${r.status}`);const raw=await r.json();const rows=Array.isArray(raw)?raw:raw?.BANKBRANCH?.ROW??raw?.ROW;if(!Array.isArray(rows)||!rows.length)throw Error('Unexpected NBU directory format');return rows;}
let rows;try{rows=await load(url);if(rows.filter(b=>String(b.TYP)==='0').length<20)throw Error('Incomplete directory');}catch(e){console.warn('Full directory:',e.message,e.cause?.message||'');try{rows=(await Promise.all([0,1,2].map(t=>load('https://bank.gov.ua/NBU_BankInfo/get_data_branch?typ='+t+'&json')))).flat();}catch(e){await fs.writeFile('data/bank-registry-status.json',JSON.stringify({checkedAt:new Date().toISOString(),error:e.message,cause:e.cause?.message||null},null,2));throw e;}}
const byId=new Map();
for(const b of rows){if(String(b.TYP)!=='0'||!(b.ID_NBU||b.IDNBU||b.GLMFO)||!b.SHORTNAME)continue;const id=String(b.ID_NBU||b.IDNBU||b.GLMFO);byId.set(id,{id,name:b.SHORTNAME,mfo:String(b.GLMFO??b.MFO??''),edrpou:String(b.KOD_EDRPOU??''),statusCode:b.STAN_GOL??b.KSTAN??null,statusName:b.NSTAN_GOL??b.N_STAN??null});}
if(byId.size<20){await fs.writeFile('data/bank-registry-status.json',JSON.stringify({checkedAt:new Date().toISOString(),error:`Only ${byId.size} head offices; preserving previous registry`}));throw Error('Incomplete head office directory');}
const result={checkedAt:new Date().toISOString(),source:url,total:byId.size,note:'TYP=0 head offices in current NBU directory; not necessarily all licensed or historically liquidated banks. Separate from bank quote coverage.',banks:[...byId.values()].sort((a,b)=>a.name.localeCompare(b.name,'uk'))};
await fs.writeFile('data/banks-registry.json.tmp',JSON.stringify(result,null,2)+'\n');await fs.rename('data/banks-registry.json.tmp','data/banks-registry.json');console.log(`NBU directory: ${result.total} head offices`);
const places=new Map();
for(const b of rows){
  if(!['0','1','2'].includes(String(b.TYP)))continue;
  const region=String(b.N_OBL??'').trim(), settlement=String(b.NP??'').trim(), address=String(b.ADRESS??'').trim(), bank=String(b.N_GOL??(String(b.TYP)==='0'?b.SHORTNAME:'')??'').trim();
  if(!region||!settlement||!address||!bank)continue;
  const key=JSON.stringify([region,settlement]);
  if(!places.has(key))places.set(key,{region,settlement,branches:[]});
  places.get(key).branches.push({bank,branch:String(b.SHORTNAME??''),address,bankMfo:String(b.GLMFO??''),branchId:String(b.DEPCODE??b.IDNBU??b.ID_NBU??''),statusCode:b.KSTAN??null,statusName:b.N_STAN??null});
}
if(places.size<20)throw Error('Too few settlements in NBU directory; retaining existing branch directory');
const settlements=[...places.values()].sort((a,b)=>a.region.localeCompare(b.region,'uk')||a.settlement.localeCompare(b.settlement,'uk'));
for(const place of settlements){place.branches=[...new Map(place.branches.map(b=>[JSON.stringify(b),b])).values()];}
const directory={checkedAt:new Date().toISOString(),source:url,note:'Довідник НБУ, не котирування. Наявність запису не означає, що каса працює, проводить обмін або має валюту. Статуси збережено як надані НБУ.',settlements: settlements.length,total: settlements.reduce((n,p)=>n+p.branches.length,0),data:settlements};
await fs.writeFile('data/city-branches.json.tmp',JSON.stringify(directory,null,2)+'\n');await fs.rename('data/city-branches.json.tmp','data/city-branches.json');
console.log(`NBU branch directory: ${directory.total} entries in ${directory.settlements} settlements`);

await fs.writeFile('data/bank-registry-status.json',JSON.stringify({checkedAt:new Date().toISOString(),banks:result.total,branches:directory.total,settlements:directory.settlements},null,2));

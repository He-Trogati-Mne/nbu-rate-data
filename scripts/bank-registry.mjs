import fs from 'node:fs/promises';
const url='https://bank.gov.ua/NBU_BankInfo/get_data_branch?json';
const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{Accept:'application/json','User-Agent':'NBU-Rate-Dataset/1.0'}});
if(!r.ok)throw Error(`NBU directory HTTP ${r.status}`);
const rows=await r.json();if(!Array.isArray(rows))throw Error('Unexpected NBU directory format');
const byId=new Map();
for(const b of rows){if(String(b.TYP)!=='0'||!b.ID_NBU||!b.SHORTNAME)continue;const id=String(b.ID_NBU);byId.set(id,{id,name:b.SHORTNAME,mfo:String(b.GLMFO??b.MFO??''),edrpou:String(b.KOD_EDRPOU??''),statusCode:b.STAN_GOL??b.KSTAN??null,statusName:b.NSTAN_GOL??b.N_STAN??null});}
if(byId.size<20)throw Error(`NBU directory returned only ${byId.size} head offices; preserving previous registry`);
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

import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {DAILY_CODES,REQUESTED_CODES} from './nbu-codes.mjs';
const read=async name=>{try{return JSON.parse(await fs.readFile('data/'+name+'.json','utf8'))}catch{return null}};
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const iso=x=>{const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(x||'');return m?m[3]+'-'+m[2]+'-'+m[1]:null};
const clean=x=>String(x||'').slice(0,280);
function stateSummary(items){const counters={total:items.length,updated:0,notUpdated:0,unknown:0};for(const x of items)counters[x.status==='updated'?'updated':x.status==='not_updated'?'notUpdated':'unknown']++;return counters;}
export async function writeServiceStatus(report,baseline=false){
 const [core,banks,files,nbu,hist,archive,health]=await Promise.all(['core-status','bank-fetch-status','bank-files','nbu','nbu-history','nbu-currency-history-status','bank-health'].map(read));
 const started=Date.parse(report.checkedAt), current=x=>Number.isFinite(started)&&Date.parse(x?.checkedAt)>=started&&(!report.runId||!x?.runId||x.runId===report.runId);
 const fetched=x=>Number.isFinite(started)&&Date.parse(x?.updatedAt)>=started;
 const coreCurrent=current(core),bankCurrent=current(banks);
 const coreFailures=Array.isArray(core?.failures)?core.failures:[];
 const bankIds=[...new Set(['privat','mono',...Object.keys(files?.known||{}),...Object.keys(banks?.banks||{})])].filter(x=>/^[a-z0-9-]+$/.test(x));
 const bankRows=await Promise.all(bankIds.map(async id=>{
   const snapshot=await read(id), detail=banks?.banks?.[id], h=health?.data?.[id];
   const isCore=id==='privat'||id==='mono';
   const checked=isCore?coreCurrent:bankCurrent;
   const failed=isCore?coreFailures.some(x=>String(x).startsWith(id+':')):detail?.status!=='updated';
   const status=!checked||(!isCore&&!detail)?'unknown':!failed&&fetched(snapshot)&&snapshot?.data?'updated':'not_updated';
   return {id,status,updatedAt:snapshot?.updatedAt||null,rateDate:detail?.rateDate||h?.rateDate||null,via:isCore?'api':detail?.via||null,reason:status==='not_updated'?clean(isCore?coreFailures.find(x=>String(x).startsWith(id+':'))||'No new validated snapshot':detail?.reason||'No new validated snapshot'):null,health:h?.status||null};
 }));
 const rows=(Array.isArray(nbu?.data)?nbu.data:[]).filter(x=>/^[A-Z]{3}$/.test(x.cc)&&valid(x.rate)&&iso(x.exchangedate));
 const quoteDate=rows.map(x=>iso(x.exchangedate)).sort().at(-1)||null;
 const quotes=new Map(rows.filter(x=>iso(x.exchangedate)===quoteDate).map(x=>[x.cc,x]));
 const currentNbu=coreCurrent&&!coreFailures.some(x=>String(x).startsWith('nbu:'))&&fetched(nbu);
 const expected=[...new Set([...DAILY_CODES,...quotes.keys()])];
 const all=[...new Set([...expected,...REQUESTED_CODES])];
 const last={};for(const [date,values] of Object.entries(hist?.data||{})){if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))continue;for(const code of all){if(valid(values[code])&&(!last[code]||last[code].date<date))last[code]={date,rate:values[code]};}}
 const currencies={};
 for(const code of all){
   const q=quotes.get(code),isExpected=expected.includes(code);
   const status=q?(currentNbu?'updated':coreCurrent?'not_updated':'unknown'):isExpected?(coreCurrent?'not_updated':'unknown'):'not_published';
   currencies[code]={status,rate:q?.rate??null,date:q?iso(q.exchangedate):null,lastRate:last[code]?.rate??null,lastDate:last[code]?.date??null,historyStatus:archive?.results?.[code]?.status||(last[code]?'ok':'pending')};
 }
 const currencyRows=expected.map(c=>currencies[c]);
 // The timestamp records the supplied existing run, not the time a local report was reconstructed.
 const completion=baseline?[files?.checkedAt,health?.checkedAt,banks?.checkedAt,core?.checkedAt,report.checkedAt].filter(x=>Number.isFinite(Date.parse(x))).sort().at(-1):new Date().toISOString();
 const value={schemaVersion:1,checkedAt:completion,startedAt:report.checkedAt,runId:report.runId||null,banks:{...stateSummary(bankRows),items:bankRows},nbu:{...stateSummary(currencyRows),updatedAt:nbu?.updatedAt||null,quoteDate,source:'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json'},currencies,stages:report.stages||{}};
 await fs.writeFile('data/service-status.json.tmp',JSON.stringify(value,null,2));await fs.rename('data/service-status.json.tmp','data/service-status.json');return value;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const report=await read('update-status');if(!report)throw Error('No update report');const value=await writeServiceStatus(report,true);console.log('Banks',JSON.stringify(value.banks).slice(0,70),'NBU',value.nbu);}

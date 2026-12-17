import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {timingSafeEqual} from 'node:crypto';
import {sources,read,save,restricted,readyVersion} from '../scripts/reserve-common.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const secret=process.env.RESERVE_API_KEY||'';if(secret.length<32)throw Error('RESERVE_API_KEY must be at least 32 characters');
let busy=false;
function auth(req){const a=Buffer.from(req.headers.authorization||''),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b);}
function run(script,cwd,env,ms){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[path.join(root,'scripts',script)],{cwd,env:{...process.env,RESERVE_API_KEY:'',NBU_RENDER_BANKS:'',...env},stdio:['ignore','ignore','ignore'],detached:true});const timer=setTimeout(()=>{try{process.kill(-p.pid,'SIGKILL');}catch{}},ms);p.once('error',e=>{clearTimeout(timer);reject(e);});p.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('parser failed or timed out'));});});}
function send(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function collect(id,nbu) {
 let dir;
 try {
 dir=await fs.mkdtemp(path.join(os.tmpdir(),'nbu-reserve-'));await fs.mkdir(path.join(dir,'data'));await save(path.join(dir,'data/nbu.json'),nbu);
 await run('fetch.js',dir,{NBU_FETCH_MODE:'banks',NBU_BANK_IDS:id,NBU_BANK_STATUS_FILE:'bank-fetch-status.json'},100000);
 const reportPath=path.join(dir,'data/bank-fetch-status.json');let report=await read(reportPath);
 if(report.banks[id]?.status!=='updated'&&!restricted(report.banks[id]?.reason)){
  await run('bank-fallbacks.mjs',dir,{NBU_UPDATE_STARTED:''},65000).catch(()=>{});report=await read(reportPath);
 }
 const status=report.banks[id];const payload=status?.status==='updated'?await read(path.join(dir,'data',id+'.json')):null;
  return {id,status,payload};
 } finally {
  if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
 }
}
const recent=new Map();
const server=http.createServer(async(req,res)=>{
 if(req.method==='GET'&&req.url==='/health')return send(res,200,{ok:true,version:readyVersion});
 if(req.method!=='POST'||!['/v1/bank','/v1/ready'].includes(req.url))return send(res,404,{error:'not found'});
 if(!auth(req))return send(res,401,{error:'unauthorized'});
 if(req.url==='/v1/ready')return send(res,200,{ready:!busy,version:readyVersion});
 try {
  let body='';
  for await(const chunk of req){
   body+=chunk;
   if(body.length>100000)throw Error('body too large');
  }
  const {id,nbu,requestId}=JSON.parse(body);
  if(!Object.hasOwn(sources,id)||!sources[id].length||!Array.isArray(nbu?.data)||nbu.data.length>200)throw Error('invalid request');
  if(nbu.data.some(x=>!x||!/^[A-Z]{3}$/.test(x.cc)||!Number.isFinite(x.rate)||x.rate<=0))throw Error('invalid anchors');
  if(requestId!==undefined && (typeof requestId!=='string'||!/^[a-f0-9-]{36}$/.test(requestId)))throw Error('invalid request id');
  const token=requestId && id+':'+requestId;
  for(const [key,value] of recent)if(value.expires<Date.now())recent.delete(key);
  let job=recent.get(token)?.job;
  if(!job){
   if(busy)return send(res,503,{error:'busy'});
   busy=true;
   job=collect(id,nbu).finally(()=>{busy=false;});
   if(token){
    if(recent.size>=64)recent.delete(recent.keys().next().value);
    recent.set(token,{job,expires:Date.now()+5*60000});
   }
  }
  send(res,200,await job);
 } catch(e){send(res,400,{error:String(e.message).slice(0,200)});}
});server.requestTimeout=180000;server.listen(Number(process.env.PORT||10000),'0.0.0.0');

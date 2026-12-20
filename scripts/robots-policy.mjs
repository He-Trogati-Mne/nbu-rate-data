const cache=new Map();
export const BOT='NBU-Rate/1.0 (+https://nbu-rate.info/)';
export function parseRobots(text,url){
 const groups=[];let group=null;
 for(const line of text.split(/\r?\n/)){const m=line.replace(/#.*$/,'').match(/^\s*([^:]+):\s*(.*?)\s*$/);if(!m)continue;const k=m[1].toLowerCase(),v=m[2];if(k==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}group.agents.push(v.toLowerCase());}else if(group&&['allow','disallow'].includes(k)&&v)group.rules.push([k,v]);}
 const bot='nbu-rate';const match=groups.filter(g=>g.agents.some(a=>a!=='*'&&bot.includes(a)));const selected=match.length?match:groups.filter(g=>g.agents.includes('*'));const u=new URL(url),target=u.pathname+u.search;let best=null;
 for(const g of selected)for(const [kind,p] of g.rules){const rx=p.replace(/\$$/,'').split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');if(!new RegExp('^'+rx+(p.endsWith('$')?'$':'')).test(target))continue;const len=p.replace(/[*$]/g,'').length;if(!best||len>best.len||len===best.len&&kind==='allow')best={kind,len};}return best?.kind!=='disallow';
}

export async function readCib(url, timeout) {
 if(!['https://cib.com.ua/robots.txt','https://cib.com.ua/uk/converter-valut'].includes(url))throw Error('Unexpected CIB URL');
 const limit=url.endsWith('/robots.txt')?512000:2000000;
 const res=await fetch(url,{headers:{'User-Agent':BOT,'Accept-Language':'uk-UA,uk;q=0.9'},
  signal:AbortSignal.timeout(timeout),redirect:'manual'});
 const status=res.status;
 if(status!==200){await res.body?.cancel();return {status,url};}
 if(!res.body)throw Error('Empty CIB response');
 const chunks=[];
 let bytes=0;
 for await (const chunk of res.body) {
  bytes+=chunk.byteLength;
  if(bytes>limit)throw Error('CIB response too large');
  chunks.push(chunk);
 }
 if(!bytes)throw Error('Empty CIB response');
 return {status,url,text:async()=>Buffer.concat(chunks).toString('utf8')};
}
async function loadPolicy(origin, page) {
 const url=origin+'/robots.txt';
 const timeout=['https://globusbank.com.ua','https://www.policombank.com','https://www.ii-bank.com.ua'].includes(origin)
  ?30000:origin==='https://cib.com.ua'?22000:15000;
 try {
  const response=page
   ? await page.goto(url,{waitUntil:'domcontentloaded',timeout})
   : origin==='https://cib.com.ua' ? await readCib(url,timeout)
   : await fetch(url,{headers:{'User-Agent':BOT},signal:AbortSignal.timeout(timeout),redirect:'error'});
  if(!response)throw Error('robots.txt unexpected empty response');
  const final=new URL(page?response.url():response.url||url);
  if(final.href!==url || page && page.url()!==url)throw Error('robots.txt unexpected redirect');
  const status=page?response.status():response.status;
  if([404,410].includes(status))return '';
  if(status!==200)throw Error('robots.txt HTTP '+status);
  let text;
  if(page && /^text\/plain\b/i.test(response.headers()['content-type']||'')){
   text=await page.evaluate(expected=>{
    if(location.href!==expected || document.contentType!=='text/plain')return null;
    return document.body?.textContent??null;
   },url);
   if(text===null)throw Error('robots.txt unexpected document');
  }else{
   text=await response.text();
  }
  if(origin==='https://cib.com.ua' && text.trim() && !/^\s*user-agent\s*:/im.test(text))throw Error('robots.txt unexpected document');
  if(/<(?:!doctype\s+html|html|iframe|script)\b/i.test(text))throw Error('robots.txt unexpected HTML');
  return text;
 }catch(e){
  if(/^robots\.txt /.test(e.message))throw e;
  const err=Error('robots.txt network: '+(e.cause?.code||e.cause?.message||e.message).split('\n')[0]);
  err.network=true;
  throw err;
 }
}

export async function checkRobots(url,page) {
 const {origin}=new URL(url);
 if(!cache.has(origin))cache.set(origin,loadPolicy(origin));
 let text;
 try {text=await cache.get(origin);}
 catch(e){
  if(!page||!e.network||e.browserAttempted)throw e;
  const retry=loadPolicy(origin,page).catch(err=>{err.browserAttempted=true;throw err;});
  cache.set(origin,retry);
  text=await retry;
 }
 if(!parseRobots(text,url))throw Error('robots.txt disallows collection');
}

export async function checkBankRobots(url,page) {
 try {await checkRobots(url,page);}
 catch(e){
  if(e.message!=='robots.txt HTTP 403' || new URL(url).hostname==='cib.com.ua')throw e;
  console.log('bank policy:',new URL(url).hostname,'robots.txt HTTP 403 (unavailable)');
 }
}

export async function readOschadPage(url, requestClient) {
 if (url!=='https://www.oschadbank.ua/currency-rate') throw Error('Unexpected Oschad URL');
 const client=requestClient ?? (await import('playwright').catch(e=>{
  if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;
  return {};
 })).request;
 if(!client){
  await checkRobots(url);
  const result=await fetch(url,{headers:{'User-Agent':BOT},redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!result.ok)throw Error('HTTP '+result.status);
  return result.text();
 }
 const session=await client.newContext({userAgent:BOT,extraHTTPHeaders:{'Accept-Language':'uk-UA,uk;q=0.9'}});
 const deadline=Date.now()+65000;
 async function read(target,policy=false) {
  for(let hop=0;hop<=3;hop++) {
   const timeout=Math.min(30000,deadline-Date.now());
   if(timeout<=0)throw Error('Oschad timeout');
   const response=await session.get(target,{timeout,maxRedirects:0});
   const status=response.status();
   if([301,302,303,307,308].includes(status)){
    const path=response.headers().location;
    if(!path || new URL(path,target).href!==target)throw Error('unexpected redirect');
    continue;
   }
   if(policy && [404,410].includes(status))return '';
   if(status!==200)throw Error('HTTP '+status);
   return response.text();
  }
  throw Error('redirect limit exceeded');
 }
 try {
  let policy;
  try {policy=await read(new URL('/robots.txt',url).href,true);}
  catch(e){
   const reason=e.message.split('\n')[0];
   throw Error('robots.txt '+(/^(HTTP |unexpected )/.test(reason)?'':'network: ')+reason);
  }
  if(/<[^>]+>/.test(policy) || (policy.trim() && !/^\s*User-agent\s*:/im.test(policy)))throw Error('robots.txt unexpected document');
  if(!parseRobots(policy,url))throw Error('robots.txt disallows collection');
  return await read(url);
 }finally{await session.dispose();}
}

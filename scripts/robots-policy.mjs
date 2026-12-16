// Respect the declared crawler policy. Never retry a denied resource with another identity.
const cache=new Map();
export const BOT='NBU-Rate/1.0 (+https://nbu-rate.info/)';
export function parseRobots(text,url){
 const groups=[];let group=null;
 for(const line of text.split(/\r?\n/)){const m=line.replace(/#.*$/,'').match(/^\s*([^:]+):\s*(.*?)\s*$/);if(!m)continue;const k=m[1].toLowerCase(),v=m[2];if(k==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}group.agents.push(v.toLowerCase());}else if(group&&['allow','disallow'].includes(k)&&v)group.rules.push([k,v]);}
 const bot='nbu-rate';const match=groups.filter(g=>g.agents.some(a=>a!=='*'&&bot.includes(a)));const selected=match.length?match:groups.filter(g=>g.agents.includes('*'));const u=new URL(url),target=u.pathname+u.search;let best=null;
 for(const g of selected)for(const [kind,p] of g.rules){const rx=p.replace(/\$$/,'').split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');if(!new RegExp('^'+rx+(p.endsWith('$')?'$':'')).test(target))continue;const len=p.replace(/[*$]/g,'').length;if(!best||len>best.len||len===best.len&&kind==='allow')best={kind,len};}return best?.kind!=='disallow';
}
// Share policy, never a stale rejected network promise. A browser may be able
// to build a valid certificate chain that the local Node trust store lacked.
async function loadPolicy(origin, page) {
 const url = origin + '/robots.txt';
 let response;
 try {
  response = page
   ? await page.goto(url, {waitUntil:'domcontentloaded',timeout:15000})
   : await fetch(url, {headers:{'User-Agent':BOT},signal:AbortSignal.timeout(15000),redirect:'error'});
 } catch (e) {
  const err = Error('robots.txt network: ' + (e.cause?.code || e.cause?.message || e.message));
  err.network = true;
  throw err;
 }
 if (!response) throw Error('robots.txt unexpected empty response');
 const final = new URL(page ? response.url() : response.url || url);
 if (final.origin !== origin || final.pathname !== '/robots.txt') throw Error('robots.txt unexpected redirect');
 const status = page ? response.status() : response.status;
 if ([404,410].includes(status)) return '';
 if (status !== 200) throw Error('robots.txt HTTP ' + status);
 const text = await response.text();
 if (/<(?:!doctype\s+html|html|iframe|script)\b/i.test(text)) throw Error('robots.txt unexpected HTML');
 return text;
}
export async function checkRobots(url, page) {
 const {origin} = new URL(url);
 if (!cache.has(origin)) cache.set(origin, loadPolicy(origin));
 let text;
 try { text = await cache.get(origin); }
 catch (e) {
  if (!page || !e.network || e.browserAttempted) throw e;
  const retry = loadPolicy(origin,page).catch(err => { err.browserAttempted = true; throw err; });
  cache.set(origin, retry);
  text = await retry;
 }
 if (!parseRobots(text,url)) throw Error('robots.txt disallows collection');
}

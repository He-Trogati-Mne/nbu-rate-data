// Respect the declared crawler policy. Never retry a denied resource with another identity.
const cache=new Map();
export const BOT='NBU-Rate/1.0 (+https://nbu-rate.info/)';
export function parseRobots(text,url){
 const groups=[];let group=null;
 for(const line of text.split(/\r?\n/)){const m=line.replace(/#.*$/,'').match(/^\s*([^:]+):\s*(.*?)\s*$/);if(!m)continue;const k=m[1].toLowerCase(),v=m[2];if(k==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}group.agents.push(v.toLowerCase());}else if(group&&['allow','disallow'].includes(k)&&v)group.rules.push([k,v]);}
 const bot='nbu-rate';const match=groups.filter(g=>g.agents.some(a=>a!=='*'&&bot.includes(a)));const selected=match.length?match:groups.filter(g=>g.agents.includes('*'));const u=new URL(url),target=u.pathname+u.search;let best=null;
 for(const g of selected)for(const [kind,p] of g.rules){const rx=p.replace(/\$$/,'').split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');if(!new RegExp('^'+rx+(p.endsWith('$')?'$':'')).test(target))continue;const len=p.replace(/[*$]/g,'').length;if(!best||len>best.len||len===best.len&&kind==='allow')best={kind,len};}return best?.kind!=='disallow';
}
export async function checkRobots(url){const u=new URL(url);if(!cache.has(u.origin))cache.set(u.origin,(async()=>{const r=await fetch(u.origin+'/robots.txt',{headers:{'User-Agent':BOT},signal:AbortSignal.timeout(10000),redirect:'error'});if([404,410].includes(r.status))return '';if(!r.ok)throw Error('robots.txt HTTP '+r.status);return r.text();})());const text=await cache.get(u.origin);if(!parseRobots(text,url))throw Error('robots.txt disallows collection');}

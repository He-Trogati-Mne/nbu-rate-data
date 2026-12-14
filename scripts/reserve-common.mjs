import fs from 'node:fs/promises';
export const sources=JSON.parse(await fs.readFile(new URL('../reserve/bank-sources.json',import.meta.url),'utf8'));
export const restricted=s=>/robots\.txt|\b(?:401|403|429)\b|captcha|access.denied|access.restricted|forbidden/i.test(String(s||''));
export const eligible=(id,v)=>Object.hasOwn(sources,id)&&sources[id].length>0&&id!=='vostok'&&v?.status!=='updated'&&!restricted(v?.reason)&&!restricted(v?.reserve?.reason)&&!v?.fallback?.attempts?.some(a=>[401,403,429].includes(a.http)||restricted(a.reason));
export const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
export async function save(p,v){await fs.writeFile(p+'.reserve-tmp',JSON.stringify(v,null,2)+'\n');await fs.rename(p+'.reserve-tmp',p);}
export function validate(id,result,old,nbu,now=Date.now()){
 const {status,payload:p}=result||{};if(status?.status!=='updated'||!p||!sources[id]?.includes(status.source))return 'unverified source';
 if(p.source!==new URL(status.source).hostname)return 'source mismatch';
 const stamp=Date.parse(p.updatedAt);if(!Number.isFinite(stamp)||Math.abs(now-stamp)>15*60000||(old?.updatedAt&&stamp<Date.parse(old.updatedAt)))return 'invalid or older timestamp';
 if(!p.data?.USD||!p.data?.EUR||JSON.stringify(p.data.USD)===JSON.stringify(p.data.EUR))return 'missing independent USD/EUR';
 if(Object.keys(old?.data||{}).some(c=>!Object.hasOwn(p.data,c)))return 'partial currency coverage';
 if(old?.ratesByType&&Object.keys(old.ratesByType).some(k=>!p.ratesByType?.[k]))return 'partial rate type coverage';
 if(old?.rateType&&p.rateType!==old.rateType)return 'rate type changed';
 if(old?.rateDate&&(!p.rateDate||p.rateDate<old.rateDate))return 'older or missing rate date';
 if(p.rateDate){const d=Date.parse(p.rateDate+'T00:00:00Z');if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==p.rateDate||now-d>5*86400000||d-now>86400000)return 'invalid rate date';}
 const anchors=Object.fromEntries(nbu.data.map(x=>[x.cc,Number(x.rate)]));
 for(const [c,q] of Object.entries(p.data)){const a=anchors[c];if(!/^[A-Z]{3}$/.test(c)||!a||typeof q.buy!=='number'||typeof q.sell!=='number'||!(q.buy>=a*.8&&q.sell<=a*1.32&&q.sell>=q.buy&&q.sell/q.buy<=1.12))return 'invalid rate '+c;}
 return null;
}

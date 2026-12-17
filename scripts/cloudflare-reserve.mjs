import { createHmac,createPublicKey,verify } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { read, save, eligible, temporaryFailure, validate } from './reserve-common.mjs';
const endpoint = 'https://api-privat.nbu-rate.info/v1/komin';
const source = 'https://cib.com.ua/uk/converter-valut';
const owner = 'He-Trogati-Mne';
const bankFile = 'data/komin.json', reportFile = 'data/bank-fetch-status.json';

function canRetry(b) {
  if (b?.status !== 'not_updated' || !eligible('komin',b)) return false;
  const network = s => temporaryFailure(s) &&
    !/certificate|ERR_CERT|TLS|SSL|disallow|captcha|access denied|\b(?:401|403|429)\b/i.test(s);
  if (!network(b.reason) || (b.reserve?.reason && !network(b.reserve.reason))) return false;
  return !(b.fallback?.attempts || []).some(a => a.http >= 400 ||
    /certificate|ERR_CERT|TLS|SSL|disallow/i.test(a.reason || ''));
}

async function getProof(value,secret) {
  if (!/^[a-f0-9]{64}$/i.test(secret || '')) return {error:'CF_JWKS_KEY_MISSING_OR_INVALID'};
  const [h,p,s] = value.split('.');
  const header = JSON.parse(Buffer.from(h,'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid || header.crit) return {error:'JWT_HEADER'};
  const r = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks',{
    redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}
  });
  if (!r.ok) return {error:'RUNNER_JWKS_HTTP_'+r.status};
  const matches = (await r.json()).keys.filter(k=>k.kid===header.kid && k.kty==='RSA' &&
    (!k.alg || k.alg==='RS256') && (!k.use || k.use==='sig'));
  if (matches.length!==1) return {error:'RUNNER_JWKS_NO_KEY'};
  const {n,e}=matches[0];
  if (!/^[a-z0-9_-]{342,683}$/i.test(n) || e!=='AQAB') return {error:'RUNNER_JWKS_KEY_FORMAT'};
  const key=createPublicKey({key:{kty:'RSA',n,e},format:'jwk'});
  if (!verify('RSA-SHA256',Buffer.from(h+'.'+p),key,Buffer.from(s,'base64url')))
    return {error:'RUNNER_JWT_INVALID'};
  const proof=createHmac('sha256',Buffer.from(secret,'hex'))
    .update(['nbu-jwks-v1',endpoint,value,n,e].join('\n')).digest('base64url');
  return {header:[n,e,proof].join('.')};
}

async function post(value,test,proof) {
  const headers={Authorization:'Bearer '+value,Accept:'application/json'};
  if (test) headers['X-NBU-Auth-Test']='1';
  if (proof) headers['X-NBU-JWKS']=proof;
  const response=await fetch(endpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(65000),headers
  });
  return {response,body:await response.json().catch(()=>null)};
}

async function getQuotes(env,test=false) {
  const oidc = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  if (oidc.protocol !== 'https:' || !oidc.hostname.endsWith('.actions.githubusercontent.com') ||
      oidc.port || oidc.username || oidc.password || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)
    return {error:'OIDC_CONFIG'};
  oidc.searchParams.set('audience',endpoint);
  const issued = await fetch(oidc,{
    headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},
    redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if (!issued.ok) return {error:'OIDC_HTTP_'+issued.status};
  const {value} = await issued.json();
  if (typeof value !== 'string' || !/^[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+$/i.test(value))
    return {error:'OIDC_RESPONSE'};
  let {response,body}=await post(value,test);
  if (response.status===503 && body?.error==='JWKS_UNAVAILABLE') {
    const relay=await getProof(value,env.CF_JWKS_KEY).catch(()=>({error:'RUNNER_JWKS_FAILED'}));
    if (relay.error) return {error:relay.error};
    ({response,body}=await post(value,test,relay.header));
    if (response.status===401) return {error:'RELAY_REJECTED'};
    if (response.ok) console.log('Cloudflare / komin: OIDC retry accepted');
  }
  if (!response.ok) {
    const known = /^(?:(?:ROBOTS|PAGE)_(?:NETWORK|TIMEOUT|TOO_LARGE|\d{3})|DISALLOWED|NO_VERIFIED_TABLE|UNKNOWN_POLICY|WAIT_60_SECONDS|UNAUTHORIZED|JWKS_UNAVAILABLE)$/;
    return {error:'WORKER_HTTP_'+response.status+(known.test(body?.error) ? '_'+body.error : '')};
  }
  return {body};
}

export async function cloudflareReserve(started, env=process.env) {
  if (!trusted(env)) return 'SKIPPED_IDENTITY';
  const report = await read(reportFile), start = Date.parse(started);
  if (report.runId !== env.GITHUB_RUN_ID || !(Date.parse(report.checkedAt) >= start))
    return 'SKIPPED_OLD_REPORT';
  const previous = report.banks?.komin;
  if (previous?.status === 'updated') return 'ALREADY_UPDATED';
  if (!canRetry(previous)) return 'SKIPPED_POLICY_OR_NON_NETWORK_ERROR';
  const nbu = await read('data/nbu.json');
  const age = Date.now() - Date.parse(nbu.updatedAt);
  if (!Array.isArray(nbu.data) || !(age >= 0 && age < 5*86400000)) return 'SKIPPED_NBU';
  const old = await read(bankFile).catch(e=>{ if (e.code !== 'ENOENT') throw e; return null; });
  const {body:q,error} = await getQuotes(env).catch(()=>({error:'OIDC_OR_WORKER_UNAVAILABLE'}));
  if (error) return error;
  const now = Date.now();
  if (q?.id !== 'komin' || q.sourceUrl !== source || q.rateType !== 'cash' ||
      !/^\d{4}-\d\d-\d\d$/.test(q.rateDate) || typeof q.updatedAt !== 'string' ||
      !(Date.parse(q.updatedAt) >= Math.max(start,now-120000) && Date.parse(q.updatedAt) <= now+30000) ||
      !(q.data?.USD && q.data?.EUR)) return 'INVALID_RESPONSE';
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(now);
  if (q.rateDate > today || Date.parse(today)-Date.parse(q.rateDate)>4*86400000) return 'INVALID_DATE';
  const data = {};
  for (const [code,quote] of Object.entries(q.data)) {
    if (!['USD','EUR','PLN','GBP'].includes(code) || !Number.isFinite(quote?.buy) ||
        !Number.isFinite(quote?.sell)) return 'INVALID_QUOTE';
    data[code] = {buy:quote.buy,sell:quote.sell};
  }
  const payload = {updatedAt:new Date(q.updatedAt).toISOString(),source:'cib.com.ua',
    sourceUrl:source,via:'reserve-cloudflare',rateDate:q.rateDate,rateType:'cash',data};
  const status = {status:'updated',source,via:payload.via,currencies:Object.keys(data),
    rateDate:payload.rateDate,rateType:payload.rateType};
  if (validate('komin',{payload,status},old,nbu,now)) return 'VALIDATION_FAILED';
  report.banks.komin = {...status,primaryReason:previous.reason,localFallback:previous.fallback || null,
    reserve:previous.reserve || null};
  report.cloudflareUpdated = 1;
  report.updated = report.refreshed = Object.values(report.banks).filter(x=>x.status==='updated').length;
  report.notUpdated = report.total - report.updated;
  if (report.errors) delete report.errors.komin;
  await save(bankFile,payload);
  await save(reportFile,report);
  return 'UPDATED';
}

function trusted(env) {
  if (env.GITHUB_ACTOR_ID !== '84377914' || env.GITHUB_ACTOR !== owner ||
      env.GITHUB_TRIGGERING_ACTOR !== owner || env.GITHUB_REPOSITORY_ID !== '1381209866' ||
      env.GITHUB_REPOSITORY !== owner+'/nbu-rate-data' || env.GITHUB_REF !== 'refs/heads/main' ||
      !['schedule','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) || !env.GITHUB_RUN_ID)
    return false;
  return true;
}

export async function testAuth(env=process.env) {
  if (!trusted(env)) return 'SKIPPED_IDENTITY';
  const {body,error}=await getQuotes(env,true).catch(()=>({error:'OIDC_OR_WORKER_UNAVAILABLE'}));
  if (error) return error;
  return ['OIDC','OIDC_RELAY'].includes(body?.auth) ? 'AUTH_OK_'+body.auth : 'INVALID_AUTH_RESPONSE';
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href && process.argv.includes('--test-auth')) {
  const result=await testAuth();
  console.log('Cloudflare / komin:',result);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY,'Cloudflare / komin: `'+result+'`\n');
  if (!result.startsWith('AUTH_OK_')) process.exitCode=1;
}

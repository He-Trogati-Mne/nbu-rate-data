// CIB only. Called after local checks and the existing Render pass.
import { read, save, eligible, temporaryFailure, validate } from './reserve-common.mjs';
const endpoint = 'https://nbu-rate-collector.nightmod.workers.dev/v1/komin';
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

async function getQuotes(env) {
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
  const response = await fetch(endpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(65000),
    headers:{Authorization:'Bearer '+value,Accept:'application/json'}
  });
  const body = await response.json().catch(()=>null);
  if (!response.ok) {
    const known = /^(?:(?:ROBOTS|PAGE)_(?:NETWORK|TIMEOUT|TOO_LARGE|\d{3})|DISALLOWED|NO_VERIFIED_TABLE|UNKNOWN_POLICY|WAIT_60_SECONDS|UNAUTHORIZED)$/;
    return {error:'WORKER_HTTP_'+response.status+(known.test(body?.error) ? '_'+body.error : '')};
  }
  return {body};
}

export async function cloudflareReserve(started, env=process.env) {
  if (env.GITHUB_ACTOR_ID !== '84377914' || env.GITHUB_ACTOR !== owner ||
      env.GITHUB_TRIGGERING_ACTOR !== owner || env.GITHUB_REPOSITORY_ID !== '1381209866' ||
      env.GITHUB_REPOSITORY !== owner+'/nbu-rate-data' || env.GITHUB_REF !== 'refs/heads/main' ||
      !['schedule','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) || !env.GITHUB_RUN_ID)
    return 'SKIPPED_IDENTITY';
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

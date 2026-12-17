import assert from 'node:assert/strict';
import {parseBankWidget,widgetBanks} from './bank-widgets.mjs';
import {currentBranch} from './bank-fallbacks.mjs';
import {parseRobots} from './robots-policy.mjs';

const anchors={USD:45,EUR:49,PLN:11,GBP:58};
const now=new Date('2026-12-16T10:30:00Z');
const parse=(id,text)=>parseBankWidget(id,text,anchors,now);
const usd={buy:45.1,sell:45.6}, eur={buy:48.7,sell:49.2}, pln={buy:10.8,sell:11.1};
const base={USD:usd,EUR:eur};
const cash=Object.entries(base).map(([currencyName,p])=>({currencyName,...p}));
const api={status:'OK',data:[],groups:[
    {type:'COMMERCIAL_CTS',data:cash.map(r=>({...r,sell:r.sell+0.05}))},
    {type:'COMMERCIAL_CASH',data:cash},{type:'NBU',data:[]}
]};
assert.deepEqual(parse('asvio',JSON.stringify(api)).data,base);
assert.equal(parse('asvio',JSON.stringify({...api,groups:api.groups.slice(0,1)})),null);
assert.deepEqual(parse('asvio','Безготівковий Валюта Купівля Продаж USD 45 46 EUR 49 50 У відділеннях Валюта Купівля Продаж <p>USD</p><span>45,1</span><span>45,6</span> EUR 48.7 49.2 *Курси валют').data,base);
const head='Курси головного офісу м. Полтава, вул. Пилипа Орлика, 40-а 16.12.2026';
const ninja=xs=>'<table><tbody>'+Object.entries(xs).map(([cc,r])=>
    '<tr class="ninja_table_row"><td>'+cc+' - UAH</td><td>'+r.buy+'</td><td>'+r.sell+'</td></tr>').join('')+'</tbody></table>';
const pol=head+ninja({...base,PLN:pln})+'Курси АТ Полтава-банк'+ninja({USD:{buy:45,sell:46},EUR:eur});
assert.deepEqual(parse('poltava',pol).data,{...base,PLN:pln});
assert.equal(parse('poltava',pol.replace('16.12','01.12')),null);
assert.equal(parse('poltava',ninja(base)+ninja(base)),null);
const items=(rows)=>'<div class="currency-items">'+rows.map(([cc,b,s])=>
    '<div class="currency-item"><div class="currency-item-title">'+cc+'</div><div>Купівля</div><div class="stat-group-value">'+b+'</div><div>Продаж</div><div class="stat-group-value">'+s+'</div></div>').join('')+'</div>';
const alt=items([['USD/UAH',45.1,45.6],['EUR/UAH',48.7,49.2],['EUR/USD',1.06,1.09]]);
assert.deepEqual(parse('altbank',alt).data,base);
assert.deepEqual(parse('altbank',alt.replaceAll('Купівля','Purchase').replaceAll('Продаж','Sale')).data,base);
assert.equal(parse('altbank','Курс валют за 2026-12-01 '+alt),null);
const side=(name,values)=>'<span>'+name+':</span><ul class="exchange-rate-list">'+Object.entries(values).map(([c,x])=>'<li><span>'+c+'</span><span class="rate">'+x+'</span></li>').join('')+'</ul>';
const ind='<div id="exchange-rate">'+side('Купівля',{USD:45.1,EUR:48.7})+side('Продаж',{EUR:49.2,USD:45.6})+'</div>';
assert.deepEqual(parse('industrial',ind).data,base);
assert.equal(parse('industrial',ind.replace('45.6','44.9')),null);
const cards=rows=>Object.entries(rows).map(([c,p])=>'<div class="currency-card text-left"><h4>'+c+'/UAH</h4><p>'+p.buy+'/'+p.sell+'</p></div>').join('');
const all={...base,PLN:pln,GBP:{buy:57,sell:59}};
const cib='Актуальний курс валют на 16.12.2026 <div id="cashBlock">'+cards(all)+'</div><div id="cardBlock">'+cards({USD:{buy:45,sell:46}})+'</div>';
assert.deepEqual(parse('komin',cib).data,all);
assert.equal(parse('komin',cib.replace('cashBlock','other')),null);
const mib='<div class="table-body"><p>Валюта</p><p>Купівля</p><p>Продаж</p><p>НБУ</p>'+Object.entries({...base,GBP:all.GBP}).map(([cc,r])=>
    '<span class="sc-demo table-col first-data">'+cc+'</span>'+[r.buy,r.sell,anchors[cc]].map(x=>'<span class="table-col"><span class="value">'+x+'</span><svg/></span>').join('')).join('')+'</div>';
assert.deepEqual(parse('mib',mib).data,{...base,GBP:all.GBP});
assert.equal(parse('mib',mib.replace('Купівля','НБУ')),null);
const ugb={key:'exchange_rates',content:{currencies:cash.map(r=>({currency:{code:r.currencyName},baseCurrency:{code:'UAH'},date:'2026-12-16',rates:[{type:'card',buyRate:42,sellRate:43},{type:'cash',buyRate:r.buy,sellRate:r.sell}]}))}};
assert.deepEqual(parse('ukrgas',JSON.stringify(ugb).replaceAll('"','\\"')).data,base);
const raif={main:cash.map(r=>({currency:r.currencyName,is_cash:true,rates:{bank:{rate_buy:r.buy,rate_sell:r.sell},nbu:{rate_buy:42,rate_sell:0}}}))};
assert.deepEqual(parse('raif','<div :currencies="'+JSON.stringify(raif).replaceAll('"','&quot;')+'">').data,base);
const raw='USD 45.10 45.60 EUR 48.70 49.20';
for(const [id,text] of Object.entries({
    pumb:'Курс валют* 16.12.2026 валюта купівля продаж '+raw+' *тільки готівковий',
    universal:'Курси валют 16.12.26 Валюта Купівля Продаж НБУ USD 45.1 45.6 45.35 EUR 48.7 49.2 48.8 Банк залишає',
    'trust-capital':'Курси готівкових валют 16.12.2026 Валюта Купівля Продаж НБУ Валюта: USD Купівля: 45.100000 Продаж: 45.600000 НБУ: 45.35 Валюта: EUR Купівля: 48.700000 Продаж: 49.200000 НБУ: 48.80 Архів курсів валют',
    radabank:'Банк Банк RB24 Конвертацiя БПК Зливки НБУ Метали НБУ Купівля Продаж '+raw+' * Курси валют Головного Банку (Дніпро, вул.',
    grant:'Валюта Купівля Продаж '+raw
}))assert.deepEqual(parse(id,text)?.data,base,id);
for(const id of widgetBanks){
    assert.equal(parse(id,'НБУ USD 45.10 EUR 48.70'),null,id);
    assert.equal(parse(id,'Валюта Купівля Продаж USD 45.1 45.6 EUR 45.1 45.6'),null,id);
    assert.equal(parse(id,'Валюта Купівля Продаж USD 45.1 45.6 EUR/USD 1.05 1.1'),null,id);
}
const checkedAt='2026-12-16T10:29:00Z',start='2026-12-16T10:28:00Z';
const cityRows=cash.map(r=>({currency:r.currencyName,buy:r.buy,sell:r.sell,kind:'bank',provider:'poltava',settlement:'Полтава',state:'updated',branch:'Головний офіс',rateType:'cash',source:'https://poltavabank.com/',checkedAt,publishedAt:'2026-12-15T22:00:00Z'}));
const branch=rows=>currentBranch('poltava',{data:{poltava:rows}},{sources:{poltava:{status:'updated'}},checkedAt},start,anchors,null,now);
assert.deepEqual(branch(cityRows).data,base);
assert.equal(branch(cityRows).rateDate,'2026-12-16');
for(const edit of [{state:'saved'},{source:'https://example.com/'},{checkedAt:'2026-12-16T09:29:00Z'},{branch:'Інше відділення'}])
    assert.equal(branch([cityRows[0],{...cityRows[1],...edit}]),null);
const precise=currentBranch('poltava',{data:{poltava:cityRows}},
    {checkedAt:'2026-12-16T10:29:00.975989+00:00',sources:{poltava:{status:'updated'}}},
    '2026-12-16T10:29:00.476Z',anchors,null,now);
assert.equal(precise.updatedAt,'2026-12-16T10:29:00.975Z');
assert.equal(parseRobots('User-agent: *\nDisallow: /','https://example.com/'),false);
console.log('Bank widget and branch tests passed');

const currencyRows=cash.map(r=>({ShortName:r.currencyName+'/UAH',Rates:[
    {OperationType:'sell',RateValue:String(r.sell).replace('.',',')},
    {OperationType:'buy',RateValue:String(r.buy).replace('.',',')}
]}));
const vst=(type='cashless',date='2026-12-16T05:00:00Z',currencies=currencyRows)=>
    '<script>dataModels.exchangeRates = '+JSON.stringify([{Date:date,TypeRates:[
        {RateType:'cross',Currencies:[{ShortName:'EUR/USD',Rates:[]}]},
        {RateType:type,Currencies:currencies}
    ]}])+';</script>';
assert.deepEqual(parse('vostok',vst()),{data:base,rateType:'cashless',rateDate:'2026-12-16'});
assert.equal(parse('vostok',vst('nbu')),null);
assert.equal(parse('vostok',vst('cashless','2026-12-01T05:00:00Z')),null);
assert.equal(parse('vostok',vst('cashless',undefined,[currencyRows[0]])),null);
assert.equal(parse('vostok',vst().replace('USD/UAH','USD/EUR')),null);
const visible=head+' Напрям Купівля Продаж EUR - UAH 48,70 49,20 USD &ndash; UAH 45.10 45.60 PLN - UAH 10.80 11.10';
assert.deepEqual(parse('poltava',visible+' Курси відділень USD - UAH 40 41').data,{...base,PLN:pln});
assert.deepEqual(parse('poltava',visible+' '+visible).data,{...base,PLN:pln});
assert.equal(parse('poltava',visible+' '+visible.replace('48,70','48,50')),null);
assert.equal(parse('poltava',visible.replace('Купівля Продаж','Продаж Купівля')),null);
assert.equal(parse('poltava',visible.replace('16.12','10.11')),null);
assert.equal(parse('poltava',visible.replace('EUR - UAH','EUR/USD')),null);
console.log('VST and Poltava parser tests passed');

const {planCollectors,eligible,validate}=await import('./reserve-common.mjs');
const config={RESERVE_API_URL:'https://collector.invalid',RESERVE_API_KEY:'x'.repeat(32)};
const ready=async (url,opts)=>{
    assert.equal(url.pathname,'/v1/ready');
    assert.equal(opts.redirect,'error');
    return Response.json({version:5,ready:true});
};
assert.deepEqual(await planCollectors({}),[]);
assert.deepEqual(await planCollectors({...config,RESERVE_BANK_IDS:'raif,pumb,komin,mib'},ready),['raif']);
assert.equal((await planCollectors(config,ready)).length,11);
assert.equal(eligible('pumb',{status:'not_updated',collector:'render'}),true);
for (const reason of ['HTTP 403','HTTP 429','robots.txt disallows collection']) {
    assert.equal(eligible('pumb',{status:'not_updated',reason}),false);
}
const source='https://my.vstbank.ua/Home/Contacts';
const result={status:{status:'updated',source},payload:{data:base,source:'my.vstbank.ua',sourceUrl:source,updatedAt:now.toISOString()}};
const nbu={data:[{cc:'USD',rate:45},{cc:'EUR',rate:49}]};
assert.equal(validate('vostok',result,null,nbu,+now),null);
assert.ok(validate('vostok',{...result,payload:{...result.payload,sourceUrl:'https://example.invalid/'}},null,nbu,+now));
assert.ok(validate('vostok',result,null,nbu,+now+3600000));
console.log('Collector routing tests passed');

const globusCash='Курси валют Детальніше Готівкові Карткові USD 45.10 / 45.60 EUR 48.70 / 49.20 GBP 57 / 59 UAH USD EUR GBP USD 45.2 / 45.9 EUR 48 / 50';
assert.deepEqual(parse('globus',globusCash).data,{...base,GBP:all.GBP});
assert.equal(parse('globus',globusCash.replace('Готівкові','')),null);
const creditCash='Готівкові операції Карткові операції On-line Дата: 16.12.2026 Валюта Купівля Продаж НБУ USD 45.10 45.60 45.33 EUR 48.70 49.20 48.80 PLN* 10.8 11.1 10.9 Дата: 16.12.2026 Валюта Купівля Продаж НБУ USD 45 46 45.3 EUR 48 50 49';
assert.deepEqual(parse('credit-agricole',creditCash).data,{...base,PLN:pln});
assert.equal(parse('credit-agricole',creditCash.replace('16.12','10.11')),null);

const {checkBankRobots,checkRobots}=await import('./robots-policy.mjs');
const {temporaryFailure}=await import('./reserve-common.mjs');
const originalFetch=globalThis.fetch;
try {
    let status=403;
    globalThis.fetch=async()=>new Response('User-agent: *\nDisallow: /rates',{status});
    await checkBankRobots('https://a.invalid/rates');
    await assert.rejects(checkRobots('https://a.invalid/rates'),/HTTP 403/);
    for (status of [401,429,500,503]) {
        await assert.rejects(checkBankRobots('https://b'+status+'.invalid/rates'),/HTTP/);
    }
    status=200;
    await assert.rejects(checkBankRobots('https://c.invalid/rates'),/disallows/);
    globalThis.fetch=async()=>{throw Error('timeout')};
    const page={
        url:()=> 'https://d.invalid/robots.txt',
        goto:async()=>({url:page.url,status:()=>200,headers:()=>({'content-type':'text/plain; charset=UTF-8'}),
            text:async()=>{throw Error('Network.getResponseBody')}}),
        evaluate:async()=> 'User-agent: *\nDisallow: /private'
    };
    await checkBankRobots('https://d.invalid/rates',page);
    await assert.rejects(checkBankRobots('https://d.invalid/private',page),/disallows/);
} finally {globalThis.fetch=originalFetch;}
assert.ok(temporaryFailure('robots.txt network: net::ERR_CERT_COMMON_NAME_INVALID at https://a.invalid/robots.txt'));
assert.ok(temporaryFailure('response.text: Protocol error (Network.getResponseBody)'));
assert.ok(!temporaryFailure('robots.txt disallows collection'));
assert.ok(!temporaryFailure('HTTP 403'));
assert.ok(temporaryFailure('page.goto: net::ERR_CONNECTION_TIMED_OUT'));
console.log('Cash rate and policy tests passed');

const table = (rows) => '<table><tr><td>Валюта</td><td>Код</td><td>Кількість одиниць</td><td>Купівля</td><td>Продаж</td><td>Курс НБУ</td></tr>'+
    Object.entries(rows).map(([cc,p])=>'<tr><td>Валюта</td><td>'+cc+'</td><td>1</td><td>'+p.buy+'</td><td>'+p.sell+'</td><td>'+anchors[cc]+'</td></tr>').join('')+'</table>';
const oschadPage = (mobile=base) => '<h1>Курс валют</h1>16.12.2026 <span>Для Мобільного Ощаду</span> <span>Для карток</span>'+
    '<div class="heading-block-currency-rate__tables">'+'<div class="heading-block-currency-rate__tables-scroll">'+table(mobile)+'</div><div class="heading-block-currency-rate__tables-scroll" style="display:none">'+table({USD:{buy:45,sell:46},EUR:{buy:48,sell:50}})+'</div></div>';
assert.deepEqual(parse('oschad',oschadPage()),{data:base,rateType:'online',rateDate:'2026-12-16'});
assert.equal(parse('oschad',oschadPage({USD:usd})),null);
assert.equal(parse('oschad',oschadPage().replace(table(base),'')),null);
for(const [before,after] of [['16.12','08.11'],['16.12','17.12'],['16.12.2026',''],['Купівля','Продаж'],['Для Мобільного Ощаду','Для карток'],['>1<','>10<']])
    assert.equal(parse('oschad',oschadPage().replace(before,after)),null,before);
assert.equal(parse('komin',cib.replace('16.12.2026','')),null);
assert.equal(parse('komin',cib.replace('16.12.2026','08.11.2026')),null);
const {readOschadPage}=await import('./robots-policy.mjs');
const osUrl='https://www.oschadbank.ua/currency-rate';
const robotsUrl=new URL('/robots.txt',osUrl).href;
async function checkSession(steps,error){
    let closed=false;
    const task=readOschadPage(osUrl,{newContext:async()=>({
        get:async(url,opts)=>{
            const [expected,status,text]=steps.shift();
            assert.equal(url,expected);
            assert.equal(opts.maxRedirects,0);
            return {status:()=>status,headers:()=>({location:text}),text:async()=>text};
        },
        dispose:async()=>{closed=true;}
    })});
    if(error)await assert.rejects(task,error);
    else assert.equal(await task,oschadPage());
    assert.equal(steps.length,0);
    assert.ok(closed);
}
const allowed=[robotsUrl,200,'User-agent: *\nDisallow: /private'];
await checkSession([[robotsUrl,302,robotsUrl],allowed,[osUrl,302,'/currency-rate'],[osUrl,200,oschadPage()]]);
await checkSession([[robotsUrl,302,'https://example.invalid/']],/unexpected redirect/);
await checkSession([[robotsUrl,200,'User-agent: *\nDisallow: /currency-rate']],/disallows/);
await checkSession([[robotsUrl,200,'<html>Loading</html>']],/unexpected document/);
await checkSession([[robotsUrl,500]],/HTTP 500/);
await checkSession([allowed,[osUrl,403]],/HTTP 403/);
await checkSession([allowed,...Array(4).fill([osUrl,302,osUrl])],/redirect limit/);
console.log('Retail rates, safe redirects and incomplete responses passed');

const apCash = 'Курси валют на сьогодні, 16.12.2026 Курс валют для готівкових операцій '+
    'Валюта Код купівля продаж долар США USD 45.10 45.60 євро EUR 48.70 49.20 Відділення банку';
const apOther = ' Курс валют для карткових операцій Валюта купівля продаж долар США 43 44 євро 46 47';
const compact = apCash.replace(' Код','').replace(' USD','').replace(' EUR','').replaceAll('.',',').replace('16,12,2026','16.12.2026');
for(const block of [apCash,compact]) {
    assert.deepEqual(parse('agroprosperis',block+apOther),{data:base,rateDate:'2026-12-16',rateType:'cash'});
    assert.equal(parse('agroprosperis',block.replace(/48[.,]70 49[.,]20/,'– –')+apOther),null);
    assert.equal(parse('agroprosperis',block.replace('16.12','07.11')+apOther),null);
    assert.equal(parse('agroprosperis',block.replace('купівля продаж','продаж купівля')+apOther),null);
}
assert.equal(parse('agroprosperis',apCash.replace('USD','EUR')),null);
const pumbTable = rows => '<table><tr><th>Пара валют</th><th>Купівля</th><th>Продаж</th></tr>'+
    Object.entries(rows).map(([cc,p])=>'<tr><td>'+cc+'—UAH</td><td>'+p.buy+'</td><td>'+p.sell+'</td></tr>').join('')+'</table>';
const pumbPage = '<input placeholder="16.12.2026" data-currency-date><a href="#single-page-rate-1">Тільки готівковий обмін</a>'+
    '<div id="single-page-rate-1">'+pumbTable(all)+'</div><div id="single-page-rate-2">'+pumbTable({USD:{buy:43,sell:44},EUR:{buy:46,sell:47}})+'</div>';
assert.deepEqual(parse('pumb',pumbPage),{data:all,rateType:'cash',rateDate:'2026-12-16'});
for(const edit of [['16.12','08.11'],['Тільки готівковий обмін','Комерційний курс'],['USD—UAH','USD—EUR'],['Купівля','НБУ'],[pumbTable(all),'']])
    assert.equal(parse('pumb',pumbPage.replace(...edit)),null);
const {readCib}=await import('./robots-policy.mjs');
await assert.rejects(readCib('https://example.invalid/robots.txt',1000),/Unexpected CIB URL/);
console.log('Agroprosperis cash layouts and PUMB cash tab tests passed');

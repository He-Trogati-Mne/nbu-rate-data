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

export const BANK_CURRENCIES = ['USD', 'EUR', 'GBP', 'PLN'];

export function stripHtmlTags(html) {
    return html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/(?:&nbsp;|&#160;|&#xA0;)/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

export function kyivDate(date = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function validDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
    if (!m) return null;
    const d = new Date(s + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s ? s : null;
}
export function sourceDate(value, utc = false) {
    if (typeof value !== 'string') return null;
    if (utc) {
        const d = new Date(value);
        return Number.isFinite(+d) ? validDate(kyivDate(d)) : null;
    }
    return validDate(value.slice(0, 10));
}
export function pageDate(text) {
    const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(text);
    return m ? validDate(`${m[3]}-${m[2]}-${m[1]}`) : null;
}
export function isFreshDate(date, now = new Date()) {
    if (!validDate(date)) return false;
    const age = (Date.parse(kyivDate(now)) - Date.parse(date)) / 86400000;
    return age >= 0 && age <= 4;
}
export function strictNumber(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string' || !/^\d+(?:[.,]\d+)?$/.test(v.trim())) return null;
    const n = Number(v.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}
function exactPair(cc, buyValue, sellValue, anchors) {
    if (!BANK_CURRENCIES.includes(cc)) return null;
    const buy = strictNumber(buyValue), sell = strictNumber(sellValue), ref = anchors[cc];
    if (buy == null || sell == null || !(ref > 0) || buy <= 0 || sell <= buy || buy < ref * .80 || sell > ref * 1.32 || (sell - buy) / buy > .12) return null;
    return { buy: Math.round(buy * 10000) / 10000, sell: Math.round(sell * 10000) / 10000 };
}
export function putPair(out, cc, b, s, anchors) {
    const pair = exactPair(cc, b, s, anchors);
    if (pair && !out[cc]) out[cc] = pair;
}
export function usableRates(data) {
    return !!(data?.USD && data?.EUR) && new Set(Object.values(data).map(x => `${x.buy}/${x.sell}`)).size === Object.keys(data).length;
}

export const widgetBanks = new Set([
    'credit-agricole', 'globus', 'agroprosperis', 'pivdenny', 'oschad', 'poltava', 'altbank', 'asvio', 'industrial', 'komin', 'mib',
    'ukrgas', 'raif', 'pumb', 'radabank', 'universal', 'trust-capital',
    'grant', 'lviv', 'vostok', 'family', 'avangard', 'idea'
]);

const amount = String.raw`(\d{1,3}(?:[.,]\d{1,8})?)`;
const currency = '(USD|EUR|GBP|PLN)';
const row = new RegExp(`(?:^|\\s)` + currency + `(?:\\s*[/–—-]\\s*UAH)?\\s+` + amount + '\\s+' + amount + '(?=\\s|$)', 'gi');
const pairRow = new RegExp(`(?:^|\\s)` + currency + `\\s*[/–—-]\\s*UAH\\s+` + amount + '\\s*/\\s*' + amount + '(?=\\s|$)', 'gi');
const labelled = new RegExp(`(?:^|\\s)` + currency + '\\s*/\\s*UAH\\s+(?:Купівля|Purchase|Buy)\\s*:?\\s*' + amount + '\\s+(?:Продаж|Sale|Sell)\\s*:?\\s*' + amount + '(?=\\s|$)', 'gi');

function displayDate(text) {
    const m = text.match(/\b(\d\d)\.(\d\d)\.(\d{4}|\d\d)\b/);
    if (m) return (m[3].length === 2 ? '20' : '') + m[3] + '-' + m[2] + '-' + m[1];
    return text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] || null;
}

function readJson(s) {
    try { return JSON.parse(s); } catch { return null; }
}

function ugbCurrencies(html) {
    const source = html.replace(/\\"/g, '"');
    const key = /"key"\s*:\s*"exchange_rates"[^]{0,400}?"currencies"\s*:\s*(?=\[)/.exec(source);
    if (!key) return [];
    const start = key.index + key[0].length;
    return embeddedArray(source, start);
}

function embeddedArray(source, start) {
    let depth = 0, quoted = false;
    for (let i = start; i < Math.min(start + 100000, source.length); i++) {
        const c = source[i];
        if (quoted && c === '\\') { i++; continue; }
        if (c === '"') quoted = !quoted;
        if (quoted) continue;
        if (c === '[') depth++;
        if (c === ']' && --depth === 0) return readJson(source.slice(start, i+1)) || [];
    }
    return [];
}

function vstQuotes(html, now) {
    const tag = /\bdataModels\.exchangeRates\s*=\s*(?=\[)/.exec(html);
    if (!tag) return null;
    const start = tag.index + tag[0].length;
    const payload=embeddedArray(html, start);
    if (!Array.isArray(payload)) return null;
    const latest=payload.filter(r=>isFreshDate(sourceDate(r?.Date,true),now) && Date.parse(r.Date)<=+now+300000)
        .sort((a,b)=>Date.parse(b.Date)-Date.parse(a.Date))[0];
    if (!Array.isArray(latest?.TypeRates)) return null;
    const groups=latest.TypeRates.filter(g=>g?.RateType==='cashless');
    if (groups.length!==1 || !Array.isArray(groups[0].Currencies)) return null;
    return {date:sourceDate(latest.Date,true), currencies:groups[0].Currencies};
}

function poltavaSection(html) {
    const plain=stripHtmlTags(html).replace(/&(?:ndash|mdash|minus|#8211|#8212|#45);/gi,'-')
        .replace(/[\u200b\u200e\ufeff]/g,'').replace(/\s+/g,' ');
    const matches=[...plain.matchAll(/Курси\s+головного\s+офісу/gi)];
    const cuts=/Курси\s+(?:АТ|відділень|головного офісу)|Курс валют при здійсненні|Карткові курси/i;
    if (matches.length) return matches.map(x=>plain.slice(x.index+x[0].length,x.index+x[0].length+900).split(cuts)[0]);
    const tables=[...html.matchAll(/<table\b[^>]*>[^]*?<\/table>/gi)].map(x=>x[0])
        .filter(t=>/ninja_table_row/i.test(t));
    return tables.length===1 ? [stripHtmlTags(tables[0])] : [];
}

function sections(html, classPattern) {
    const stack = [], found = [];
    for (const tag of html.matchAll(/<\/?div\b[^>]*>/gi)) {
        if (tag[0][1] === '/') {
            const start = stack.pop();
            if (start) found.push(html.slice(start,tag.index));
        } else {
            const classes = tag[0].match(/\sclass\s*=\s*["']([^"']*)["']/i)?.[1] || '';
            stack.push(classPattern.test(classes) ? tag.index + tag[0].length : null);
        }
    }
    return found;
}

function tableRows(table) {
    return [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r =>
        [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>stripHtmlTags(c[1])));
}

// Some days the bank explicitly publishes dashes in both cash rows.
// A card or online quote on the same page must never replace a cash quote.
export function emptyAgroCashDate(html, now=new Date()) {
    const text=stripHtmlTags(html.replace(/<template\b[^>]*>[^]*?<\/template>/gi,' '))
        .replace(/&(?:ndash|mdash|minus|#8211|#8212|#45);/gi,'–');
    const stamp=text.match(/на сьогодні[,:]?\s*(\d{2}\.\d{2}\.\d{4})\b/i);
    const date=stamp && pageDate(stamp[1]);
    if (!date || !isFreshDate(date,now)) return null;
    const parts=text.split(/Курс валют для готівкових операцій/i);
    if(parts.length!==2)return null;
    const cash=parts[1].split(/Відділення банку|Курс валют (?:для|в)\s/i)[0];
    return /Валюта\s+(?:Код\s+)?Купівля\s+Продаж\s+долар США\s+(?:USD\s+)?[-–—−]\s+[-–—−]\s+євро\s+(?:EUR\s+)?[-–—−]\s+[-–—−]\s*$/i.test(cash) ? date : null;
}

export function parseBankWidget(id, html, anchors, now = new Date()) {
    if (!widgetBanks.has(id) || typeof html !== 'string') return null;
    const data = {};
    let invalid = false, rateDate = null, rateType = 'cash', branch;
    const add = (code, buy, sell) => {
        const cc = String(code).toUpperCase();
        if (!BANK_CURRENCIES.includes(cc)) return;
        const p = exactPair(cc, buy, sell, anchors);
        if (!p) { if (cc === 'USD' || cc === 'EUR') invalid = true; return; }
        if (data[cc] && (data[cc].buy !== p.buy || data[cc].sell !== p.sell)) invalid = true;
        data[cc] = p;
    };
    const rows = (text, re = row) => {
        for (const [,cc,b,s] of text.matchAll(re)) add(cc,b,s);
    };
    const setDate = d => {
        if (d && ((rateDate && rateDate !== d) || !isFreshDate(d,now))) invalid = true;
        if (d) rateDate = d;
    };
    if (id !== 'ukrgas' && id !== 'vostok') {
        html = html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|template)\b[^>]*>[^]*?<\/\1>/gi,' ');
    }
    const text = stripHtmlTags(html);
    let m;
    if (id === 'agroprosperis') {
        const stamp = text.match(/на сьогодні[,:]?\s*(\d{2}\.\d{2}\.\d{4})\b/i);
        if (!stamp || !pageDate(stamp[1])) return null;
        setDate(pageDate(stamp[1]));
        const tables = [...html.matchAll(/<table\b[^>]*\bclass=["'][^"']*\bs-exchange-page-table\b[^"']*["'][^>]*>([\s\S]*?)<\/table>/gi)];
        if (tables.length) {
            const cash = tables.filter(t=>{
                const before = stripHtmlTags(html.slice(0,t.index));
                const heading = before.split(/Курс валют (?:для|в)\s+/i).at(-1);
                return /^готівкових операцій(?:\s|$)/i.test(heading);
            });
            if (cash.length !== 1) return null;
            const grid = tableRows(cash[0][1]);
            const header = grid.shift()?.join('|').toLowerCase();
            if (!/^валюта\|(?:код\|)?купівля\|продаж$/.test(header)) return null;
            const width = header.split('|').length;
            for (const cells of grid) {
                if (cells.length !== width) continue;
                const cc = /^долар США$/i.test(cells[0])?'USD':/^євро$/i.test(cells[0])?'EUR':null;
                if (!cc) continue;
                if (width === 4 && cells[1].toUpperCase() !== cc) return null;
                add(cc,cells.at(-2),cells.at(-1));
            }
        } else {
            const block = text.split(/Курс валют для готівкових операцій/i)[1]?.split(/Відділення банку|Курс валют (?:для|в)\s/i)[0];
            const table = block?.match(/Валюта\s+(?:Код\s+)?Купівля\s+Продаж\s+(.+)$/i);
            if (!table) return null;
            for (const [,name,code,buy,sell] of table[1].matchAll(/(?:^|\s)(Долар США|Євро)\s+(?:(USD|EUR)\s+)?([\d.,]+)\s+([\d.,]+)(?=\s|$)/gi)) {
                const cc = /^Євро$/i.test(name) ? 'EUR' : 'USD';
                if (code && code.toUpperCase() !== cc) return null;
                add(cc,buy,sell);
            }
        }
    } else if (id === 'pivdenny') {
        const stamp = text.match(/Курс на дату\s*:?\s*(\d{2}\.\d{2}\.\d{4})/i);
        if (stamp) setDate(displayDate(stamp[1]));
        rateType = 'bank_buy_sell';
        const wrappers = sections(html,/(?:^|\s)exchangeRates__wrapper(?:\s|$)/i);
        if (wrappers.length) {
            const candidates = wrappers.filter(x=>/^Валюта Код Купівля Продаж НБУ(?:\s|$)/i.test(stripHtmlTags(x)));
            if (candidates.length !== 1) return null;
            const grid = sections(candidates[0],/(?:^|\s)exchangeRates__row(?:\s|$)/i)
                .map(r=>sections(r,/(?:^|\s)exchangeRates__column(?:\s|$)/i).map(stripHtmlTags));
            if (grid.shift()?.join('|').toLowerCase() !== 'валюта|код|купівля|продаж|нбу') return null;
            for (const cells of grid) if (cells.length===5) add(cells[1],cells[2],cells[3]);
        } else {
            const branchRates = text.split(/Курси валют у відділеннях/i)[1]?.split(/Курси валют у Pivdenny|Крос-курси/i)[0];
            if (!branchRates || !/Купівля Продаж НБУ/i.test(branchRates)) return null;
            rows(branchRates.slice(0,1900),/\b(USD|EUR|GBP|PLN)\s+([\d.,]+)\s+([\d.,]+)\s+[\d.,]+(?=\s|$)/gi);
        }
    } else if (id === 'idea') {
        const start = text.match(/(?:^|\s)Готівкові(?:\s+Карткові)?\s+Валюта\s+Купівля\s+Продаж\s+/i);
        if (!start) return null;
        const body = text.slice(start.index+start[0].length).split(/Карткові|Валюта Купівля|Конвертер валют|Курс НБУ/i)[0];
        const entries = body.match(/^(?:(?:USD|EUR|GBP|PLN|CHF)\s+\d{1,3}[.,]\d{1,6}\s+\d{1,3}[.,]\d{1,6}(?:\s+|$)){2,5}/i);
        if (!entries) return null;
        const dateLabel = text.slice(Math.max(0,start.index-150),start.index).match(/(?:станом на|курс валют на|дата)\s*:?\s*(\d{2}\.\d{2}\.\d{4})/i);
        if(dateLabel) setDate(displayDate(dateLabel[1]));
        rows(entries[0]);
    } else if (id === 'lviv' && /Онлайн курс валют\s+(?:Купівля Продаж\s+)?USD\s+/i.test(text)) {
        const main = text.match(/Онлайн курс валют\s+(?:Купівля Продаж\s+)?(USD\s+[\d.,]+\s+[\d.,]+\s+EUR\s+[\d.,]+\s+[\d.,]+(?:\s+(?:PLN|GBP)\s+[\d.,]+\s+[\d.,]+){0,2})(?=\s|$)/i);
        if (!main) return null;
        rows(main[1]);
        rateType = 'online';
    } else if (id === 'lviv' && /ExchangeOnline_item__/i.test(html)) {
        rateType = 'online';
        const panels = sections(html,/(?:^|\s)ExchangeOnline_exchange-online[_-]+content__\S+/i);
        if (panels.length !== 1) return null;
        for (const item of sections(panels[0],/(?:^|\s)ExchangeOnline_item__\S+/i)) {
            const cc = item.match(/<span\b[^>]*>\s*(USD|EUR|GBP|PLN)\s*<\/span>/i)?.[1];
            if (!cc) continue;
            const values = [...item.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(p=>
                stripHtmlTags(p[1].replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi,'')));
            if (values.length !== 2) return null;
            add(cc,values[1],values[0]);
        }
    } else if (id === 'oschad') {
        const date = text.match(/Курс валют\s+(\d\d\.\d\d\.\d{4})\b/i);
        const tabs = html.split(/<div\b[^>]*\bclass=["']heading-block-currency-rate__tables["']/i);
        if (!date || tabs.length !== 2 || !/Для Мобільного Ощаду\s+Для карток$/i.test(stripHtmlTags(tabs[0]))) return null;
        setDate(pageDate(date[1]));
        const panels = tabs[1].split(/<div\b[^>]*\bclass=["']heading-block-currency-rate__tables-scroll["']/i);
        if (panels.length !== 3 || /display\s*:\s*none/i.test(panels[1].split('>')[0])) return null;
        const table = panels[1].match(/<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
        if (!table || !rateDate) return null;
        const cells = tableRows(table);
        if (cells.shift()?.join('|') !== 'Валюта|Код|Кількість одиниць|Купівля|Продаж|Курс НБУ') return null;
        for (const row of cells) {
            if (row.length === 6 && row[2] === '1') add(row[1],row[3],row[4]);
        }
        rateType = 'online';
    } else if (id === 'globus') {
        const cash = text.match(/Курси валют\s+(?:Детальніше\s+)?Готівкові\s+Карткові\s+(.{1,420}?)(?=\s+UAH\b|Новини|$)/i);
        if (!cash) return null;
        rows(cash[1],/(?:^|\s)(USD|EUR|GBP|PLN)\s+(\d{1,3}(?:[.,]\d+)?)\s*\/\s*(\d{1,3}(?:[.,]\d+)?)(?=\s|$)/gi);
    } else if (id === 'credit-agricole') {
        const first=text.match(/Готівкові операції\s+Карткові операції.{0,240}?Дата:\s*(\d\d\.\d\d\.\d{4})\s+Валюта Купівля Продаж НБУ\s+(.{1,650}?)(?=Дата:|Період:|$)/i);
        if (!first) return null;
        setDate(displayDate(first[1]));
        rows(first[2],/(?:^|\s)(USD|EUR|GBP|PLN)\*?\s+([\d.,]+)\s+([\d.,]+)\s+[\d.,]+(?=\s|$)/gi);
    } else if (id === 'vostok') {
        const block = vstQuotes(html,now);
        if (!block) return null;
        setDate(block.date);
        rateType = 'cashless';
        for (const cur of block.currencies) {
            const cc = /^(USD|EUR|GBP|PLN)\/UAH$/.exec(cur?.ShortName)?.[1];
            if (!cc || !Array.isArray(cur.Rates)) continue;
            const buy = cur.Rates.filter(r=>r?.OperationType==='buy');
            const sell = cur.Rates.filter(r=>r?.OperationType==='sell');
            if (buy.length!==1 || sell.length!==1) return null;
            add(cc, buy[0].RateValue, sell[0].RateValue);
        }
    } else if (id === 'asvio') {
        const api = readJson(html);
        if (api) {
            if (api.status !== 'OK' || !Array.isArray(api.groups)) return null;
            const groups = api.groups.filter(g=>g?.type === 'COMMERCIAL_CASH');
            if (groups.length !== 1 || !Array.isArray(groups[0].data)) return null;
            for (const r of groups[0].data) add(r?.currencyName, r?.buy, r?.sell);
        } else {
            m = text.match(/(?:У|В) відділеннях(?: банку)?\s+Валюта\s+Купівля\s+Продаж\s+(.{1,350})/i);
            if (!m) return null;
            rows(m[1].split(/[*]|Безготівков|Картков|Курс НБУ|Валюта Купівля/i)[0]);
        }
    } else if (id === 'industrial') {
        const block = html.match(/<div\b[^>]*\bid=["']exchange-rate["'][^>]*>([^]{1,12000}?<\/ul>[^]{1,12000}?<\/ul>)/i);
        if (!block) return null;
        const sides = {};
        for (const [,label,list] of block[1].matchAll(/(Купівля|Продаж)\s*:?[^]{0,500}?<ul\b[^>]*>([^]*?)<\/ul>/gi)) {
            const key = /Купівля/i.test(label) ? 'buy' : 'sell';
            if (sides[key]) return null;
            const side = sides[key] = {};
            for (const [,item] of list.matchAll(/<li\b[^>]*>([^]*?)<\/li>/gi)) {
                const r = stripHtmlTags(item).match(/^(USD|EUR|GBP|PLN)\s+(\d+(?:[.,]\d+)?)$/);
                if (!r) continue;
                if (side[r[1]]) return null;
                side[r[1]] = r[2];
            }
        }
        for (const [cc,b] of Object.entries(sides.buy || {})) add(cc,b,sides.sell?.[cc]);
        rateType = 'bank_buy_sell';
    } else if (id === 'komin') {
        const cash = html.split(/\bid=["']cashBlock["']/i)[1]?.split(/\bid=["']cardBlock["']/i)[0];
        setDate(displayDate(text.match(/Актуальний курс валют на\s+(\S+)/i)?.[1] || ''));
        if (!rateDate) return null;
        if (cash) {
            for (const [,card] of cash.matchAll(/<div\b[^>]*class=["'][^"']*\bcurrency-card\b[^"']*["'][^>]*>([^]{1,1200}?)<\/div>/gi))
                rows(stripHtmlTags(card),pairRow);
        }
        if (!usableRates(data)) {
            // A header must supply its own pair. Never splice it into a partial cash table.
            if (Object.keys(data).length) return null;
            const header = html.match(/<a\b[^>]*class=["'][^"']*\bheader-exchange\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1];
            if (!header) return null;
            for (const [,li] of header.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
                const pair = stripHtmlTags(li.replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi,''))
                    .match(/^(USD|EUR)\s+([\d.,]+)\s*\/\s*([\d.,]+)$/i);
                if (pair) add(pair[1],pair[2],pair[3]);
            }
        }
    } else if (id === 'poltava') {
        const sections = poltavaSection(html);
        const hasHeading = /Курси\s+головного\s+офісу/i.test(text);
        for (const section of sections) {
            if (/Продаж\s+Купівля/i.test(section)) return null;
            const date = displayDate(section.slice(0,225));
            if (hasHeading && !date) return null;
            setDate(date);
            const body = section.split(/(?:Напрям|Валюта)\s+Купівля\s+Продаж/i);
            if (body.length>2) return null;
            const found=[...body.at(-1).matchAll(/\b(USD|EUR|GBP|PLN)\s*[-–—−/]\s*UAH\s+(\d{1,3}(?:[.,]\d{1,6})?)\s+(\d{1,3}(?:[.,]\d{1,6})?)(?=\s|$)/gi)];
            if (!found.length) continue;
            if (!['USD','EUR'].every(cc=>found.some(r=>r[1].toUpperCase()===cc))) return null;
            for (const [,cc,b,s] of found) add(cc,b,s);
        }
        if (hasHeading) branch='Головний офіс, Полтава';
    } else if (id === 'altbank') {
        setDate(displayDate(text.match(/(?:Курс валют (?:за|на)|Exchange rates? (?:for|on))\s+(\S+)/i)?.[1] || ''));
        const shownDate = html.match(/<span\b[^>]*class=["'][^"']*\bcurrency-date\b[^"']*["'][^>]*>([^<]+)<\/span>/i);
        if (shownDate) {
            const iso = displayDate(shownDate[1]);
            if (!iso) return null;
            setDate(iso);
        }
        const tabs = sections(html,/(?:^|\s)tabs(?:\s|$)/);
        const scope = tabs.find(t=>/\bcurrency-items\b/.test(t)) || html;
        const groups = sections(scope,/(?:^|\s)currency-items(?:\s|$)/);
        if (!groups.length) return null;
        if (groups.length > 1) {
            const labels = sections(html,/(?:^|\s)selector-item(?:\s|$)/).map(stripHtmlTags);
            const index = labels.findIndex(x=>/^(?:Відділення|Branches)$/i.test(x));
            if (index<0 || labels.length!==groups.length) return null;
            rows(stripHtmlTags(groups[index]),labelled);
        } else rows(stripHtmlTags(groups[0]),labelled);
    } else if (id === 'mib') {
        const blocks = html.split(/class=["'][^"']*\btable-body\b[^"']*["'][^>]*>/i).slice(1);
        for (const block of blocks) {
            const header = stripHtmlTags(block.slice(0,1600));
            if (!/^Валюта Купівля Продаж (?:Курс )?НБУ/i.test(header)) continue;
            for (const part of block.split(/class=["'][^"']*\bfirst-data\b[^"']*["'][^>]*>/i).slice(1)) {
                const cc = part.match(/^\s*(USD|EUR|GBP|PLN)\s*<\/span>/i)?.[1];
                const values = [...part.matchAll(/<span\b[^>]*class=["']value["'][^>]*>([^<]*)<\/span>/gi)];
                if (cc && values.length >= 3) add(cc,values[0][1],values[1][1]);
            }
        }
        rateType = 'bank_buy_sell';
    } else if (id === 'ukrgas') {
        const list = ugbCurrencies(html);
        if (!Array.isArray(list)) return null;
        for (const r of list) {
            if (r?.baseCurrency?.code !== 'UAH' || !Array.isArray(r.rates) || !BANK_CURRENCIES.includes(r.currency?.code)) continue;
            for (const p of r.rates.filter(p=>p?.type === 'cash')) {
                if (!r.date) return null;
                setDate(r.date);
                add(r.currency.code,p.buyRate,p.sellRate);
            }
        }
    } else if (id === 'raif') {
        const raw = html.match(/:currencies="([^"]+)"/)?.[1];
        const rates = readJson(raw?.replace(/&quot;|&#34;/g,'"').replace(/&amp;/g,'&'));
        for (const list of [rates?.main,rates?.other]) {
            if (!Array.isArray(list)) continue;
            for (const r of list) {
                const p = r?.rates?.bank;
                if (!r?.is_cash || !p || !BANK_CURRENCIES.includes(r.currency)) continue;
                if (p.ends_at && !(Date.parse(p.ends_at) >= +now)) return null;
                add(r.currency,p.rate_buy,p.rate_sell);
            }
        }
    } else if (id === 'radabank') {
        for (const r of text.matchAll(/Банк\s+RB24.{0,110}?Метали НБУ\s+Купівля Продаж (.{1,380}?)\s*\*?\s*Курси валют Головного Банку\s*\(Дніпро/gi))
            rows(r[1]);
        branch = 'Головний банк, Дніпро';
    } else if (id === 'trust-capital' && /comCurrencyRatePager_/i.test(html)) {
        const tables = [...html.matchAll(/<table\b[^>]*\bid=["']comCurrencyRatePager_\d+["'][^>]*>([\s\S]*?)<\/table>/gi)];
        if (tables.length !== 1) return null;
        const grid = tableRows(tables[0][1]);
        if (grid.shift()?.join('|').toLowerCase() !== 'дата|валюта|купівля|продаж|нбу') return null;
        const observations = [];
        let newest = '';
        for (const cells of grid) {
            if (!cells.length) continue;
            if (cells.length !== 5 || !/^\d{2}\.\d{2}\.\d{4}$/.test(cells[0])) return null;
            const date = pageDate(cells[0]);
            if (!date) return null;
            const cc = cells[1].toUpperCase();
            if (!BANK_CURRENCIES.includes(cc)) continue;
            if (date > newest) newest = date;
            observations.push({date, cc, buy:cells[2], sell:cells[3]});
        }
        if (!isFreshDate(newest,now)) return null;
        setDate(newest);
        for (const r of observations) if (r.date === newest) add(r.cc,r.buy,r.sell);
        rateType = 'bank_buy_sell';
    } else if (id === 'trust-capital') {
        m = text.match(/Курси готівкових валют\s+(\S+)\s+Валюта Купівля Продаж НБУ\s+(.{1,950}?)(?:Архів курсів валют|$)/i);
        if (!m || !displayDate(m[1])) return null;
        setDate(displayDate(m[1]));
        rows(m[2],/Валюта:\s*(USD|EUR|GBP|PLN)\s+Купівля:\s*([\d.,]+)\s+Продаж:\s*([\d.,]+)\s+НБУ:/gi);
        rows(m[2]);
    } else if (id === 'pumb' && /data-currency-date\b|single-page-rate-1/i.test(html)) {
        const dateInput = html.match(/<input\b[^>]*\bdata-currency-date\b[^>]*>/i)?.[0];
        const date = dateInput?.match(/\bvalue=["']([^"']+)["']/i)?.[1] ||
                     dateInput?.match(/\bplaceholder=["']([^"']+)["']/i)?.[1];
        if (!date || !pageDate(date)) return null;
        setDate(pageDate(date));
        if (!/<a\b[^>]*\bhref=["']#single-page-rate-1["'][^>]*>\s*Тільки готівковий обмін\s*<\/a>/i.test(html)) return null;
        const panel = html.match(/<div\b[^>]*\bid=["']single-page-rate-1["'][^>]*>\s*<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
        if (!panel || !/^Пара валют Купівля Продаж\s/i.test(stripHtmlTags(panel))) return null;
        for (const [,tr] of panel.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
            const match = stripHtmlTags(tr).match(/^(USD|EUR|GBP|PLN)\s*[-–—/]\s*UAH\s+([\d.,]+)\s+([\d.,]+)$/i);
            if (match) add(match[1],match[2],match[3]);
        }
    } else if (id === 'universal' && /<tr\b[^>]*class=["']head["']/i.test(html)) {
        const stamp = text.match(/Курси валют\s+(\d\d\.\d\d\.\d{2,4})\s+Валюта/i);
        if (!stamp || !displayDate(stamp[1])) return null;
        setDate(displayDate(stamp[1]));
        const grids = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(x=>tableRows(x[1]))
            .filter(grid=>grid[0]?.join('|').toLowerCase()==='валюта|купівля|продаж|нбу');
        if (grids.length !== 1) return null;
        for (const cells of grids[0].slice(1)) {
            if (cells.length===4) add(cells[0],cells[1],cells[2]);
        }
    } else if (id === 'pumb' || id === 'universal') {
        const re = id === 'pumb'
            ? /Курс валют\s*\*?\s+(\S+)\s+Валюта Купівля Продаж\s+(.{1,450}?)\s*\*\s*тільки готівковий/gi
            : /Курси валют\s+(\S+)\s+Валюта Купівля Продаж НБУ\s+(.{1,550}?)(?:Банк залишає|Курси конвертації|$)/gi;
        for (const r of text.matchAll(re)) {
            if (!displayDate(r[1])) return null;
            setDate(displayDate(r[1]));
            rows(r[2]);
        }
    } else {

        if (id === 'grant') {
            rows(text,labelled);
            const cash = text.match(/(?:Курс(?:и)? (?:готівкових )?валют|Готівковий курс)(.{1,1000})/i);
            if (cash) {
                const block = cash[1].split(/Безготівков|Картков|Курс НБУ|Архів/i)[0];
                setDate(displayDate(block.slice(0,75)));
                if (/Купівля\s+Продаж/i.test(block)) rows(block);
            }
        }
        rateType = 'bank_buy_sell';
        for (const r of text.matchAll(/(?:Валюта|Код валюти|Currency)\s+(?:Купівля|Купівля банком|Buy)\s+(?:Продаж|Продаж банком|Sell)\s+(?:(?:Курс )?(?:НБУ|NBU)\s+)?((?:(?:USD|EUR|GBP|PLN|CHF)(?:\s*\/\s*UAH)?(?:\s+\d{1,3}(?:[.,]\d+)?){2,3}(?=\s|$)\s*){2,8})/gi)) {
            setDate(displayDate(text.slice(Math.max(0,r.index-65),r.index)));
            rows(r[1]);
        }
    }
    if (invalid || !usableRates(data)) return null;
    return { data, rateType, rateDate, ...(branch ? {branch} : {}) };
}

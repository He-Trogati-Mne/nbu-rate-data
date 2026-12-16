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
// These sources have several adjacent products. Never fall back to a pair of
// arbitrary nearby numbers if the expected widget or buy/sell labels disappear.
export const widgetBanks = new Set([
    'poltava', 'altbank', 'asvio', 'industrial', 'komin', 'mib',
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

// Decode the embedded array as data. Never execute script text from a bank.
function ugbCurrencies(html) {
    const source = html.replace(/\\"/g, '"');
    const key = /"key"\s*:\s*"exchange_rates"[^]{0,400}?"currencies"\s*:\s*(?=\[)/.exec(source);
    if (!key) return [];
    const start = key.index + key[0].length;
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
    if (id !== 'ukrgas') {
        html = html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|template)\b[^>]*>[^]*?<\/\1>/gi,' ');
    }
    const text = stripHtmlTags(html);
    let m;
    if (id === 'asvio') {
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
        if (!cash) return null;
        setDate(displayDate(text.match(/Актуальний курс валют на\s+(\S+)/i)?.[1] || ''));
        for (const [,card] of cash.matchAll(/<div\b[^>]*class=["'][^"']*\bcurrency-card\b[^"']*["'][^>]*>([^]{1,1200}?)<\/div>/gi))
            rows(stripHtmlTags(card),pairRow);
    } else if (id === 'poltava') {
        const head = html.split(/Курси\s+головного\s+офісу/i)[1];
        const block = (head || html).split(/Курси\s+АТ\s+Полтава|Курси\s+відділень|Курс валют при здійсненні/i)[0];
        const tables = [...block.matchAll(/<table\b[^>]*>[^]*?<\/table>/gi)].map(x=>x[0])
            .filter(t=>/Напрям\s+Купівля\s+Продаж/i.test(stripHtmlTags(t)) || /ninja_table_row/.test(t));
        if (tables.length !== 1) return null;
        const table = tables[0];
        if (!table || /Продаж\s+Купівля/i.test(stripHtmlTags(table))) return null;
        if (head) {
            setDate(displayDate(stripHtmlTags(block.split(/<table/i)[0]).slice(0,240)));
            branch = 'Головний офіс, Полтава';
        }
        for (const [,tr] of table.matchAll(/<tr\b[^>]*>([^]*?)<\/tr>/gi)) {
            const cells = [...tr.matchAll(/<td\b[^>]*>([^]*?)<\/td>/gi)].map(c=>stripHtmlTags(c[1]));
            const cc = cells[0]?.match(/^(USD|EUR|GBP|PLN)\s*[-–—/]\s*UAH$/i)?.[1];
            if (cc && cells.length === 3) add(cc,cells[1],cells[2]);
        }
    } else if (id === 'altbank') {
        setDate(displayDate(text.match(/(?:Курс валют за|Exchange rates? (?:for|on))\s+(\S+)/i)?.[1] || ''));
        const block = html.split(/class=["'][^"']*\bcurrency-items\b[^"']*["'][^>]*>/i)[1];
        if (!block) return null;
        rows(stripHtmlTags(block.slice(0,24000)),labelled);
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
    } else if (id === 'trust-capital') {
        m = text.match(/Курси готівкових валют\s+(\S+)\s+Валюта Купівля Продаж НБУ\s+(.{1,950}?)(?:Архів курсів валют|$)/i);
        if (!m || !displayDate(m[1])) return null;
        setDate(displayDate(m[1]));
        rows(m[2],/Валюта:\s*(USD|EUR|GBP|PLN)\s+Купівля:\s*([\d.,]+)\s+Продаж:\s*([\d.,]+)\s+НБУ:/gi);
        rows(m[2]);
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
        // Only an explicitly labelled exchange table can replace a missing quote.
        // Some banks display independent widgets with a repeated currency heading.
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

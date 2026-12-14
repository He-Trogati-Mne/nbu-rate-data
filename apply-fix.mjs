import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const [mode,folder]=process.argv.slice(2), root=path.resolve(folder||'.'), here=path.dirname(fileURLToPath(import.meta.url));
const codes=['BDT','IDR','LBP','VND'];
const changes=new Map();
function read(p){return fs.readFileSync(path.join(root,p),'utf8');}
function edit(p,fn){const old=read(p),next=fn(old);if(next!==old)changes.set(p,next);}
function replace(s,a,b){if(s.includes(b))return s;if(!s.includes(a))throw Error('Expected code not found: '+a);return s.replace(a,b);}
function addList(s,name){const re=new RegExp('(const '+name+'\\s*=\\s*\\[)([\\s\\S]*?)(\\];)');if(!re.test(s))throw Error('List not found: '+name);return s.replace(re,(_,a,body,z)=>{const missing=codes.filter(c=>!new RegExp("['\"]"+c+"['\"]").test(body));return a+(missing.length?body.trimEnd().replace(/,?$/,',')+'\n    '+missing.map(c=>`'${c}'`).join(',')+'\n':body)+z;});}
if(mode==='data'){
 edit('scripts/fetch.js',s=>{s=addList(s,'NBU_HISTORY_CURRENCIES');return replace(s,'return Math.round((rate / u) * 10000) / 10000;','return [\'BDT\',\'IDR\',\'LBP\',\'VND\'].includes(code) ? rate / u : Math.round((rate / u) * 10000) / 10000;');});
 edit('scripts/update-all.mjs',s=>{s=replace(s,'supported.has(v.cc)&&valid(v.rate)','(supported.has(v.cc)||[\'BDT\',\'IDR\',\'LBP\',\'VND\'].includes(v.cc))&&valid(v.rate)');return replace(s,'const val=Math.round(v.rate*10000)/10000;','const val=[\'BDT\',\'IDR\',\'LBP\',\'VND\'].includes(v.cc)?v.rate:Math.round(v.rate*10000)/10000;');});
 for(const p of ['scripts/backfill-missing-nbu.mjs','.github/workflows/nbu-currency-history.yml']){const next=fs.readFileSync(path.join(here,p),'utf8');if(!fs.existsSync(path.join(root,p))||read(p)!==next)changes.set(p,next);}
}else if(mode==='site'){
 edit('docs/nbu-app.js',s=>{s=addList(s,'CURRENCIES');
 s=replace(s,'function currencyName(code) { return t(code) || code; }',`function currencyName(code) { const names={BDT:['Бангладеська така','Bangladeshi taka'],IDR:['Індонезійська рупія','Indonesian rupiah'],LBP:['Ліванський фунт','Lebanese pound'],VND:['В’єтнамський донг','Vietnamese dong']}; return names[code]?.[currentLang==='en'?1:0] || t(code) || code; }`);
 s=replace(s,"const url = flagUrl(code);",`const extraFlags={BDT:'🇧🇩',IDR:'🇮🇩',LBP:'🇱🇧',VND:'🇻🇳'};\n            if(extraFlags[code]) return '<span class="rate-flag-fallback" aria-label="'+code+'">'+extraFlags[code]+'</span>';\n            const url = flagUrl(code);`);
 s=replace(s,'const d = decimals == null ? currentDecimals() : decimals;','const base = decimals == null ? currentDecimals() : decimals;\n            const d = n !== 0 && Math.abs(n) < 0.01 ? Math.max(base, Math.min(10, Math.ceil(-Math.log10(Math.abs(n))) + 2)) : base;');
 s=replace(s,'const item = rates[code]; if (!item) return;','const item = rates[code]; if (!item) return;\n                const dec = Number(item.rate) > 0 && Number(item.rate) < 0.01 ? Math.max(currentDecimals(), Math.min(10, Math.ceil(-Math.log10(Number(item.rate))) + 2)) : currentDecimals();\n                const eps = 0.5 * Math.pow(10, -dec);');
 return s;});
 // Only bump existing versioned references, not unrelated page code.
 function walk(dir){for(const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith('.html'))edit(p,s=>s.replace(/(nbu-app\.js)(?:\?v=[^"'\s<>]+)?(?=["'])/g,'$1?v=currency-fix-20261214'));}}
 walk('docs');
}else throw Error('Usage: node apply-fix.mjs data|site "path to repository"');
// Validate JS before writing any changes.
for(const [p,s] of changes)if(/\.(?:m?js)$/.test(p)){const r=spawnSync(process.execPath,['--check','--input-type='+ 'module'],{input:s,encoding:'utf8'});if(r.status!==0)throw Error(p+'\n'+r.stderr);}
for(const [p,s] of changes){const dest=path.join(root,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,s);console.log('Updated '+p);}
console.log('Done. Review git diff before commit.');

import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const src=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(process.argv[2]||'.');
const exists=async p=>fs.access(p).then(()=>true,()=>false);
if(!await exists(path.join(root,'scripts/update-all.mjs'))||!await exists(path.join(root,'scripts/reserve-common.mjs'))||!await exists(path.join(root,'.github/workflows/reserve.yml')))throw Error('Choose the nbu-rate-data repository with the reserve update already installed.');
// Preserve edits to the current workflow, including unrelated inputs and steps.
const replacements=[['minfin-catalog.mjs','exchanger-catalog.mjs'],['minfin-catalog-status','exchanger-catalog-status'],['MINFIN_CURRENCIES','EXCHANGER_CURRENCIES'],['MINFIN_EXTRA_URLS','EXCHANGER_EXTRA_URLS'],['Валюти Minfin через кому','Валюти обмінників через кому'],['Додаткові публічні URL Minfin для міст','Додаткові публічні URL оголошень для міст'],['Chromium для Minfin','Chromium для каталогу обмінників'],['Каталог обмінників Minfin','Каталог обмінників'],['Minfin: ${found.length}','Exchanger catalog: ${found.length}'],['Minfin address tests passed','Exchanger address tests passed'],["provider:'minfin'","provider:new URL(base).hostname"],["source:'Minfin — Валютний аукціон'","source:new URL(base).origin+'/ua/currency/auction/'"]];
const rewrite=s=>replacements.reduce((v,[a,b])=>v.replaceAll(a,b),s);
const old=path.join(root,'scripts/minfin-catalog.mjs'), dest=path.join(root,'scripts/exchanger-catalog.mjs');
if(await exists(old)&&await exists(dest))throw Error('Both parser files exist; compare before migration.');
if(await exists(old)){await fs.writeFile(dest,rewrite(await fs.readFile(old,'utf8')));await fs.unlink(old);}else if(!await exists(dest)){await fs.copyFile(path.join(src,'scripts/exchanger-catalog.mjs'),dest);}
for(const f of ['.github/workflows/reserve.yml','scripts/update-all.mjs','RESERVE-SETUP.md','README.md']){const p=path.join(root,f);if(await exists(p)){const s=await fs.readFile(p,'utf8');const n=rewrite(s);if(n!==s)await fs.writeFile(p,n);}}
const a=path.join(root,'data/minfin-catalog-status.json'),b=path.join(root,'data/exchanger-catalog-status.json');
if(await exists(a)&&!await exists(b))await fs.rename(a,b);
console.log('Exchanger catalog migration complete. Review git diff and run node scripts/exchanger-catalog.mjs --self-test.');

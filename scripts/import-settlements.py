#!/usr/bin/env python3
"""Import the official KATOTTG workbook. Requires openpyxl. No partial publication."""
import argparse, io, json, re, urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from openpyxl import load_workbook
SOURCE='https://mindev.gov.ua/storage/app/sites/1/uploaded-files/kodifikator-07-07.xlsx'
REGIONS=dict(zip('01 05 07 12 14 18 21 23 26 32 35 44 46 48 51 53 56 59 61 63 65 68 71 73 74 80 85'.split(),'simferopol vinnytsia lutsk dnipro donetsk zhytomyr uzhhorod zaporizhzhia ivano-frankivsk kyiv kropyvnytskyi luhansk lviv mykolaiv odesa poltava rivne sumy ternopil kharkiv kherson khmelnytskyi cherkasy chernivtsi chernihiv kyiv sevastopol'.split()))
CODE=re.compile(r'UA\d{17}$')
def parse(wb):
    # Official layout: five hierarchy columns, category, name. Detect rows by valid code and category.
    best=[]
    for ws in wb.worksheets:
        rows=[]
        for raw in ws.iter_rows(values_only=True):
            v=[str(x).strip() if x is not None else '' for x in raw]
            codes=[(i,x) for i,x in enumerate(v) if CODE.fullmatch(x)]
            if not codes:continue
            i,code=codes[-1]; cats={'О':'O','O':'O','Р':'P','P':'P','Н':'H','H':'H','М':'M','M':'M','С':'C','C':'C','Х':'X','X':'X','Т':'X','T':'X','К':'K','K':'K','В':'B','B':'B'}
            cat=next(((j,cats[x]) for j,x in enumerate(v) if j>i and x in cats),None)
            if not cat:continue
            j,kind=cat; name=next((x for x in v[j+1:] if x and not CODE.fullmatch(x)), '')
            if name:rows.append((code,kind,name))
        if len(rows)>len(best):best=rows
    regions=defaultdict(list); seen=set()
    for code,kind,name in best:
        if kind=='K' and code[2:4] in ('80','85'):kind='M'
        if kind not in ('M','X','C') or code in seen:continue
        region=REGIONS.get(code[2:4]);
        if not region:continue
        seen.add(code)
        # Parent codes have a separate unique system number; match hierarchy prefix instead.
        regions[region].append([code,name,kind,'',''])
    parents={}
    for code,kind,name in best:
        if kind in ('P','H'):parents[(kind,code[:6 if kind=='P' else 9])]=name
    for rows in regions.values():
        for r in rows:r[3]=parents.get(('P',r[0][:6]),'');r[4]=parents.get(('H',r[0][:9]),'')
    if len(seen)<25000 or set(regions)!=set(REGIONS.values()):raise ValueError(f'Incomplete workbook: {len(seen)} settlements, {len(regions)} regions; existing directory untouched')
    return regions

def main():
    p=argparse.ArgumentParser();p.add_argument('--file',type=Path);p.add_argument('--url',default=SOURCE);a=p.parse_args()
    if a.file:blob=a.file.read_bytes()
    else:
        with urllib.request.urlopen(urllib.request.Request(a.url,headers={'User-Agent':'NBU-Rate/1.0'}),timeout=60) as r:blob=r.read(30_000_000)
    regions=parse(load_workbook(io.BytesIO(blob),read_only=True,data_only=True));root=Path('data/settlements');root.mkdir(parents=True,exist_ok=True)
    old=root/'index.json';counts={k:len(v) for k,v in regions.items()}
    if old.exists():
        prior=json.loads(old.read_text(encoding='utf-8')); total=sum(prior.get('regions',{}).values())
        if total and sum(counts.values())<total*.95:raise ValueError('Unexpected shrinkage; refusing to replace directory')
    def save(p,value):
        tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8');tmp.replace(p)
    for key,rows in regions.items():save(root/(key+'.json'),sorted(rows,key=lambda x:x[1]))
    save(old,{'complete':True,'regions':counts,'source':'КАТОТТГ','sourceUrl':a.url,'updatedAt':datetime.now(timezone.utc).isoformat(),'total':sum(counts.values())});print('KATOTTG:',sum(counts.values()),'settlements')
if __name__=='__main__':main()

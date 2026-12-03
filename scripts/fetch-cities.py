#!/usr/bin/env python3
"""Local cash quotes only; never substitute nationwide rates. Standard library only."""
import json, os, re, sys, unicodedata, concurrent.futures
from datetime import datetime, timezone, timedelta
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from urllib.parse import urljoin, urlparse
from zoneinfo import ZoneInfo

ROOT=Path('data'); PIR='https://www.piraeusbank.ua/ua/home/kursy-valyut'; CENT='https://centro-finance.com.ua/city/kyiv/'
REGIONS={'Київ':'kyiv','Вінниця':'vinnytsia','Луцьк':'lutsk','Дніпро':'dnipro','Житомир':'zhytomyr','Ужгород':'uzhhorod','Запоріжжя':'zaporizhzhia','Івано-Франківськ':'ivano-frankivsk','Кропивницький':'kropyvnytskyi','Львів':'lviv','Миколаїв':'mykolaiv','Одеса':'odesa','Полтава':'poltava','Рівне':'rivne','Суми':'sumy','Тернопіль':'ternopil','Харків':'kharkiv','Херсон':'kherson','Хмельницький':'khmelnytskyi','Черкаси':'cherkasy','Чернівці':'chernivtsi','Чернігів':'chernihiv','Ірпінь':'kyiv','Біла Церква':'kyiv','Ковель':'lutsk','Кременчук':'poltava','Кривий Ріг':'dnipro','Кам’янське':'dnipro','Кам’янець-Подільський':'khmelnytskyi','Умань':'cherkasy','Шпола':'cherkasy'}
def norm(s): return unicodedata.normalize('NFC',s).replace('’',"'").replace('ʼ',"'").strip().casefold()
NAMES={norm(k):k for k in REGIONS}
def iso(dt): return dt.astimezone(timezone.utc).isoformat(timespec='seconds')
def now(): return datetime.now(timezone.utc)
class Page(HTMLParser):
    def __init__(self,html):
        super().__init__(convert_charrefs=True);self.parts=[];self.links=[];self.headings=[];self.skip=0;self.anchor=None;self.heading=None;self.feed(html)
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style','noscript'): self.skip+=1
        if tag=='a': self.anchor=[dict(attrs).get('href',''),[]]
        if tag=='h1': self.heading=[]
    def handle_endtag(self,tag):
        if tag in ('script','style','noscript'): self.skip=max(0,self.skip-1)
        if tag=='a' and self.anchor: self.links.append((self.anchor[0],' '.join(self.anchor[1])));self.anchor=None
        if tag=='h1' and self.heading is not None: self.headings.append(' '.join(self.heading));self.heading=None
    def handle_data(self,data):
        if self.skip:return
        s=' '.join(data.split())
        if not s:return
        self.parts.append(s)
        if self.anchor:self.anchor[1].append(s)
        if self.heading is not None:self.heading.append(s)
    @property
    def text(self):return ' '.join(self.parts)
def fetch(url):
    with urlopen(Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; NBU-Rate/1.0; https://nbu-rate.info/)','Accept':'text/html','Cache-Control':'no-cache'}),timeout=15) as r:
        if urlparse(r.geturl()).hostname not in ('www.piraeusbank.ua','piraeusbank.ua','centro-finance.com.ua','www.centro-finance.com.ua'):raise ValueError('Unexpected redirect')
        return Page(r.read(5_000_000).decode(r.headers.get_content_charset() or 'utf-8',errors='replace'))
RATE=r'(?:\d{1,3}[.,]\d{1,4}|[-–—])'
def row(city,provider,kind,branch,code,buy,sell,url,checked,published=None):
    try:b,s=float(buy.replace(',','.')),float(sell.replace(',','.'))
    except ValueError:return None
    if not (1<=b<=s<=200 and s/b<=1.2):return None
    return dict(city=REGIONS[city],settlement=city,provider=provider,kind=kind,branch=branch,currency=code,buy=b,sell=s,source=url,rateType='cash',checkedAt=iso(checked),updatedAt=iso(published or checked),publishedAt=iso(published) if published else None,state='updated')
def piraeus(page,checked):
    text=page.text; h=re.search(r'Готівкові курси покупки/продажу іноземних валют',text,re.I)
    if not h:raise ValueError('cash heading missing')
    text=re.sub(r'\b(USD|EUR|GBP)\s*/\s*UAH',r'\1/UAH',text[h.end():]); parts=re.split(r'Від\s*\.\s*',text);header=parts[0]
    if not re.search(r'USD/UAH.*EUR/UAH.*GBP/UAH',header):raise ValueError('unexpected currency order')
    rows=[]
    for part in parts[1:]:
        m=re.search(r'^.*?\s+(м\s*\.\s*[^,]+,\s*.*?)\s+('+RATE+r')\s+('+RATE+r')\s+('+RATE+r')\s+('+RATE+r')\s+('+RATE+r')\s+('+RATE+r')(?=\s|$)',part)
        if not m:continue
        address=m[1];city=NAMES.get(norm(re.sub(r'^м\s*\.\s*','',address.split(',')[0])))
        if not city:continue
        for i,code in enumerate(('USD','EUR','GBP')):
            q=row(city,'piraeus','bank',address,code,m[2+i*2],m[3+i*2],PIR,checked)
            if q:rows.append(q)
    if not rows:raise ValueError('no verified branch rows')
    return rows

def centro(page,city,url,checked):
    if not any(norm(re.sub(r'^КУРС\s+ВАЛЮТ\s*[.\-:]\s*','',h,flags=re.I))==norm(city) for h in page.headings):raise ValueError('city heading mismatch')
    m=re.search(r'Курс валют:\s*(\d{1,2})[.:](\d{2})\s+(\d{2})[./](\d{2})[./](\d{4})',page.text,re.I)
    if not m:raise ValueError('published date missing')
    hh,mm,d,mo,y=map(int,m.groups()); published=datetime(y,mo,d,hh,mm,tzinfo=ZoneInfo('Europe/Kyiv'))
    if published>checked+timedelta(minutes=15):raise ValueError('future source date')
    if checked-published>timedelta(days=3):raise ValueError('source quote older than 3 days')
    text=page.text[m.end():].split('Курс валют постійно')[0];rows=[]
    if not re.search(r'Валюта\s+Купівля\s+Продаж',text,re.I):raise ValueError('rate column labels missing')
    for q in re.finditer(r'\b(USD|EUR|PLN|GBP|GBR)\b\s+('+RATE+r')\s+('+RATE+r')',text):
        r=row(city,'centro-finance','exchange','', 'GBP' if q[1]=='GBR' else q[1],q[2],q[3],url,checked,published)
        if r:rows.append(r)
    if len({q['currency'] for q in rows})<2:raise ValueError('no verified rates')
    return rows

def write(name,value):
    ROOT.mkdir(exist_ok=True);p=ROOT/name;tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');tmp.replace(p)
def main():
    checked=now();oldpath=ROOT/'cities.json';old=json.loads(oldpath.read_text(encoding='utf-8')) if oldpath.exists() else {'data':{}}
    prev=[r for rows in old['data'].values() for r in rows];out=[];status={};tasks={}
    def attempt(key,fn):
        try:rows=fn();return key,rows,None
        except Exception as e:return key,[],str(e)
    tasks['piraeus']=lambda:piraeus(fetch(PIR),checked)
    try:
        index=fetch(CENT); urls={}
        for href,label in index.links:
            city=NAMES.get(norm(label));url=urljoin(CENT,href);p=urlparse(url)
            if city and p.scheme=='https' and p.hostname in ('centro-finance.com.ua','www.centro-finance.com.ua') and re.fullmatch(r'/city/[^/]+/?',p.path):urls[city]=url
        # The provider currently routes /city/kyiv/ to Kovel; validate the heading, never assume Kyiv.
        if not urls:raise ValueError('no city links')
        for city,url in urls.items():tasks['centro:'+city]=lambda city=city,url=url:centro(fetch(url),city,url,checked)
    except Exception as e:status['centro:index']={'status':'error','reason':str(e)}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for key,rows,error in ex.map(lambda kv:attempt(*kv),tasks.items()):
            status[key]={'status':'error','reason':error} if error else {'status':'updated','rows':len(rows)}
            print(key,status[key]);out.extend(rows)
    def key(r):return (r['provider'],r['settlement'],r['branch'],r['currency'])
    fresh={key(r):r for r in out}
    for r in prev:
        if key(r) not in fresh:
            fresh[key(r)]={**r,'state':'saved'}
        elif r.get('publishedAt') and fresh[key(r)].get('publishedAt') and r['publishedAt']>fresh[key(r)]['publishedAt']:
            fresh[key(r)]={**r,'state':'saved'}
    data={}
    for r in fresh.values():data.setdefault(r['city'],[]).append(r)
    write('cities.json',{'schemaVersion':1,'updatedAt':iso(checked),'data':data})
    write('cities-status.json',{'checkedAt':checked.isoformat(),'runId':os.environ.get('GITHUB_RUN_ID'),'updated':sum(x['status']=='updated' for x in status.values()),'total':len(status),'quoteRows':len(out),'settlements':len({r['settlement'] for r in out}),'failed':sum(x['status']=='error' for x in status.values()),'sources':status})
    print(f'Local quotes: {len(out)} new observations, {len(fresh)} saved rows')
    if not out:raise SystemExit('No city source succeeded; previous records preserved.')
def test():
    checked=datetime(2026,12,3,12,tzinfo=timezone.utc)
    p=Page('<h1>Готівкові курси покупки/продажу іноземних валют</h1><div>USD/UAH EUR/UAH GBP/UAH</div><div>Від.02</div><div>м. Київ, пр-т. Миру, 13</div><div>45.05 45.35</div><div>49.25 49.69</div><div>- -</div><div>Від.37 м. Ірпінь, вул. Т. Шевченка, 4а 45.05 45.35 49.25 49.69 - -</div>')
    r=piraeus(p,checked);assert len(r)==4 and r[2]['settlement']=='Ірпінь' and r[0]['publishedAt'] is None
    p=Page('<h1>КУРС ВАЛЮТ. Полтава</h1><p>Курс валют: 09.00 02/12/2026. Наказ №235</p><table><tr><th>Валюта</th><th>Купівля</th><th>Продаж</th></tr><tr><td>USD</td><td>45.10</td><td>45.40</td></tr><tr><td>GBR</td><td>58.30</td><td>59.50</td></tr></table>');r=centro(p,'Полтава',CENT,checked);assert len(r)==2 and r[1]['currency']=='GBP'
    for city,dt in [('Київ',checked),('Полтава',checked+timedelta(days=7))]:
        try:centro(p,city,CENT,dt)
        except ValueError:pass
        else:raise AssertionError('invalid location/date accepted')
    print('City parser self-test passed')
if __name__=='__main__':test() if '--self-test' in sys.argv else main()

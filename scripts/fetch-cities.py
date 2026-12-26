"""Local cash quotes only; never substitute nationwide rates. Standard library only."""
import json, os, re, sys, unicodedata, concurrent.futures
from datetime import datetime, timezone, timedelta
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from urllib.parse import urlparse, urljoin
from urllib.error import HTTPError

from zoneinfo import ZoneInfo

ROOT=Path('data'); PIR='https://www.piraeusbank.ua/ua/home/kursy-valyut'; POL='https://poltavabank.com/'
UA='NBU-Rate/1.0 (+https://nbu-rate.info/)'
SOURCES={'piraeus': 'https://www.piraeusbank.ua/ua/home/kursy-valyut', 'poltava': 'https://poltavabank.com/', 'accord': 'https://accordbank.com.ua/ua/retail/currency-exchange/?tab=crossrates_tab', 'mtb': 'https://mtb.ua/currency', 'polikom': 'https://www.policombank.com/kurs-valjut', 'radabank': 'https://www.radabank.com.ua/', 'kredo': 'https://kredobank.com.ua/info/kursy-valyut/commercial'}
SOURCES.update({'unex':'https://unexbank.ua/privatnim-osobam/kursi-valyut','clearing':'https://clhs.com.ua/ua/kursi-valyut','bizbank':'https://www.bisbank.com.ua/kurs-valyut/'})
HOSTS={urlparse(u).hostname for u in SOURCES.values()} | {'piraeusbank.ua','www.poltavabank.com','www.accordbank.com.ua','www.mtb.ua','policombank.com','radabank.com.ua','www.kredobank.com.ua','www.clhs.com.ua','bisbank.com.ua'}
REGIONS={'Київ':'kyiv','Вінниця':'vinnytsia','Луцьк':'lutsk','Дніпро':'dnipro','Житомир':'zhytomyr','Ужгород':'uzhhorod','Запоріжжя':'zaporizhzhia','Івано-Франківськ':'ivano-frankivsk','Кропивницький':'kropyvnytskyi','Львів':'lviv','Миколаїв':'mykolaiv','Одеса':'odesa','Полтава':'poltava','Рівне':'rivne','Суми':'sumy','Тернопіль':'ternopil','Харків':'kharkiv','Херсон':'kherson','Хмельницький':'khmelnytskyi','Черкаси':'cherkasy','Чернівці':'chernivtsi','Чернігів':'chernihiv','Ірпінь':'kyiv','Біла Церква':'kyiv','Ковель':'lutsk','Кременчук':'poltava','Кривий Ріг':'dnipro','Кам’янське':'dnipro','Кам’янець-Подільський':'khmelnytskyi','Умань':'cherkasy','Шпола':'cherkasy'}
REGIONS.update({'Глухів':'sumy','Ромни':'sumy','Звягель':'zhytomyr','Мукачево':'uzhhorod'})
NAMA_SLUGS={'Дніпро':'','Житомир':'zhytomyr','Запоріжжя':'zaporizhzhia','Івано-Франківськ':'ivano-frankivsk','Кам’янське':'kamianske','Київ':'kyiv','Кременчук':'kremenchuk','Львів':'lviv','Одеса':'odesa','Полтава':'poltava','Ужгород':'uzhhorod','Хмельницький':'khmelnytskyi','Чернівці':'chernivtsi'}
NAMA_URLS={city:'https://'+(slug+'.' if slug else '')+'namomente.ua/rates' for city,slug in NAMA_SLUGS.items()}
SOURCES.update({'namomente':NAMA_URLS['Дніпро'],'kit-group':'https://kit-group.kursvalut.com/'})
HOSTS.update(urlparse(u).hostname for u in [*NAMA_URLS.values(),SOURCES['kit-group']])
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
ROBOTS_CACHE={}
def robots_allowed(raw,url):
    groups=[];group=None
    for line in raw.splitlines():
        line=line.split('#',1)[0]
        if ':' not in line:continue
        k,v=(x.strip() for x in line.split(':',1));k=k.lower()
        if k=='user-agent':
            if group is None or group[1]:group=([],[]);groups.append(group)
            group[0].append(v.lower())
        elif group and k in ('allow','disallow') and v:group[1].append((k,v))
    specific=[g for g in groups if any(a!='*' and a in 'nbu-rate' for a in g[0])]
    selected=specific or [g for g in groups if '*' in g[0]]
    u=urlparse(url);target=u.path+('?' + u.query if u.query else '');matches=[]
    for _,rules in selected:
        for kind,rule in rules:
            pattern='^'+'.*'.join(re.escape(x) for x in rule.rstrip('$').split('*'))+('$' if rule.endswith('$') else '')
            if re.search(pattern,target):matches.append((len(rule.replace('*','').replace('$','')),kind=='allow'))
    return max(matches,default=(0,True))[1]

def fetch(url):
    parsed=urlparse(url)
    if parsed.scheme!='https' or parsed.hostname not in HOSTS:raise ValueError('Source not allowlisted')
    robots_url=f'https://{parsed.netloc}/robots.txt'
    try:
        if robots_url in ROBOTS_CACHE:raw=ROBOTS_CACHE[robots_url]
        else:
            with urlopen(Request(robots_url,headers={'User-Agent':UA}),timeout=10) as r:
                if urlparse(r.geturl()).hostname not in HOSTS:raise ValueError('Unexpected robots redirect')
                raw=r.read(512_000).decode('utf-8',errors='replace')
            ROBOTS_CACHE[robots_url]=raw
    except HTTPError as e:
        if e.code not in (404,410):raise ValueError(f'robots.txt HTTP {e.code}; source skipped') from e
        raw=''
    if not robots_allowed(raw,url):raise ValueError('robots.txt disallows collection')
    with urlopen(Request(url,headers={'User-Agent':UA,'Accept':'text/html','Cache-Control':'no-cache'}),timeout=15) as r:
        if urlparse(r.geturl()).hostname not in HOSTS:raise ValueError('Unexpected redirect')
        return Page(r.read(5_000_000).decode(r.headers.get_content_charset() or 'utf-8',errors='replace'))

def allowed(r):
    expected=SOURCES.get(r.get('provider'))
    source=r.get('source','')
    same=source==expected or (r.get('provider')=='bizbank' and source in BIS_URLS.values())
    if r.get('provider') in ('namomente','kit-group'):
        return r.get('kind')=='exchange' and r.get('rateType')=='cash' and (source==NAMA_URLS.get(r.get('settlement')) if r['provider']=='namomente' else source==SOURCES['kit-group'])
    return expected is not None and same and r.get('kind')=='bank' and r.get('rateType')=='cash'

RATE=r'(?:\d{1,3}[.,]\d{1,4}|[-–—])'
NEW_RATE=r'(?:\d{1,3}(?:[.,]\d{1,4})?|[-–—])'
def row(city,provider,kind,branch,code,buy,sell,url,checked,published=None):
    try:b,s=float(buy.replace(',','.')),float(sell.replace(',','.'))
    except ValueError:return None
    limits={'USD':(10,150),'EUR':(10,180),'GBP':(10,200),'PLN':(1,50),'MDL':(.1,20)}
    lo,hi=limits.get(code,(.01,200))
    if not (lo<=b<=s<=hi and s/b<=1.3):return None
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

def poltava(page,checked):
    m=re.search(r'Курси головного офісу\s+(м\s*\.\s*Полтава\s*,\s*[^\d]+?\d+[^\s]*?)\s+(\d{2}\.\d{2}\.\d{4})\s+Напрям\s+Купівля\s+Продаж\s+(.*?)\s+Курси АТ Полтава[-– ]банк',page.text,re.I)
    if not m:raise ValueError('Verified head office table missing')
    address=m[1]; published=datetime.strptime(m[2],'%d.%m.%Y').replace(tzinfo=ZoneInfo('Europe/Kyiv'))
    if published.date()>checked.astimezone(ZoneInfo('Europe/Kyiv')).date() or checked-published>timedelta(days=4):raise ValueError('Invalid quote date')
    rows=[]
    for q in re.finditer(r'\b(USD|EUR|PLN|GBP)\s*[-–—/]\s*UAH\s+('+RATE+r')\s+('+RATE+r')(?=\s|$)',m[3]):
        r=row('Полтава','poltava','bank',address,q[1],q[2],q[3],POL,checked,published)
        if r:
            r['publishedPrecision']='date';rows.append(r)
    if not rows:raise ValueError('No head office rates')
    return rows


def date_at(text,checked,fmt='%d.%m.%Y'):
    dt=datetime.strptime(text,fmt).replace(tzinfo=ZoneInfo('Europe/Kyiv'))
    if dt>checked+timedelta(minutes=5) or checked-dt>timedelta(days=4):raise ValueError('Invalid quote date')
    return dt

def local_rows(provider,city,branch,quotes,checked,published=None,precision=None,scope='branch'):
    rows=[]
    for code,b,s in quotes:
        r=row(city,provider,'bank',branch,code,b,s,SOURCES[provider],checked,published)
        if r:
            r['scope']=scope
            if precision:r['publishedPrecision']=precision
            rows.append(r)
    if not rows:raise ValueError('No valid local cash quotes')
    if len({r['currency'] for r in rows})!=len(rows):raise ValueError('Duplicate currency; ambiguous table')
    return rows

def polikom(page,checked):
    m=re.search(r'Курс валют для готівкових операцій від (\d{2}\.\d{2}\.\d{4})\s+Дійсний за адресою:\s*(м\.\s*Чернігів,\s*проспект Перемоги,\s*39)\s+Валюта\s+Купівля\s+Продаж\s+(.*?)\s+Курс валют для карткових операцій',page.text,re.I)
    if not m:raise ValueError('Cash table/address missing')
    return local_rows('polikom','Чернігів',m[2],re.findall(r'\b(USD|EUR|PLN)\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')(?=\s|$)',m[3]),checked,date_at(m[1],checked),'date')

def accord(page,checked):
    m=re.search(r'Офіційний курс гривні щодо іноземних валют в касах Акордбанку.*?Оновлено\s+(\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2})\s+Код валюти\s+Валюта\s+Курс купівлі\s+Курс продажу\s+(.*?)\s+Зазначені курси валют встановлені для відділення\s*№\s*9,.*?\(м\.\s*Київ,\s*вул\.\s*Стеценка,\s*буд\.\s*6\)',page.text,re.I)
    if not m:raise ValueError('Branch 9 cash table missing')
    quotes=re.findall(r'\b(USD|EUR|PLN)\s+(?:Долар США|Євро|Польський злотий)\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')(?=\s|$)',m[2],re.I)
    return local_rows('accord','Київ','Відділення №9, вул. Стеценка, 6',quotes,checked,date_at(m[1],checked,'%d.%m.%Y %H:%M'))

def mtb(page,checked):
    m=re.search(r'Дані курси встановлені для Центрального відділення ПАТ [«"“]?МТБ БАНК[»"”]?\s+в м\.\s*Одеса\.\s*В інших відділеннях банку курси валют можуть відрізнятися\.\s*Купівля\s+Продаж\s+(.*?)\s+Офіційний курс гривні',page.text,re.I)
    if not m:raise ValueError('Odesa central branch table missing')
    pairs=re.findall(r'\b(USD|EUR|GBP|MDL)\s+('+NEW_RATE+r')\s+UAH\b',m[1]); n=len(pairs)//2
    if len(pairs)!=2*n or n<2 or [c for c,_ in pairs[:n]]!=[c for c,_ in pairs[n:]] or len({c for c,_ in pairs[:n]})!=n:raise ValueError('Unexpected buy/sell columns')
    return local_rows('mtb','Одеса','Центральне відділення, Одеса',[(c,b,pairs[i+n][1]) for i,(c,b) in enumerate(pairs[:n])],checked)

def radabank(page,checked):
    matches=re.findall(r'Банк\s+Банк\s+RB24\s+Конвертац[іi]я\s+БПК\s+Зливки\s+НБУ\s+Метали НБУ\s+Купівля\s+Продаж\s+(.*?)\s+\*?\s*Курси валют Головного Банку\s*\(Дніпро,\s*вул\.\s*В\.\s*Мономаха,\s*5\)',page.text,re.I)
    parsed=[re.findall(r'\b(USD|EUR|PLN)\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')(?=\s|$)',m) for m in matches]
    if not parsed or any(x!=parsed[0] for x in parsed):raise ValueError('Ambiguous head office rates')
    return local_rows('radabank','Дніпро','Головний банк, вул. В. Мономаха, 5',parsed[0],checked)

def kredo(page,checked):
    m=re.search(r'Всі курси валют\s+Код валюти\s+Назва валюти\s+Продаж\s+Купівля\s+Номінал\s+(.*?)\s+Тут вказано комерційні курси Кредобанку у відділеннях\s+м\.\s*Львів',page.text,re.I)
    if not m:raise ValueError('Lviv cash table missing')
    q=re.findall(r'\b\d{3}\s+(USD|EUR|PLN|GBP)\s+(?:Долар США|Євро|Польський злотий|Фунт стерлінгів)\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')\s+1(?=\s|$)',m[1],re.I)
    d=re.search(r'Станом на\s+(\d{1,2})\s+([а-яіїєґ]+)\s+(\d{4})',page.text,re.I)
    if not d:raise ValueError('Missing publication date')
    months='січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня'.split()
    stamp=f'{int(d[1]):02d}.{months.index(d[2].lower())+1:02d}.{d[3]}'
    return local_rows('kredo','Львів','Курси відділень Львова (не окремої каси)',[(c,b,a) for c,a,b in q],checked,date_at(stamp,checked),'date','city')

# One adapter per bank, separate city endpoint for each officially linked BIS page.
BIS_SLUGS={'Київ':'kyyiv','Полтава':'poltava'}
# Additional URLs must be discovered from official city links, not guessed.
BIS_URLS={city:SOURCES['bizbank']+slug+'/' for city,slug in BIS_SLUGS.items()}
def clearing(page,checked):
    m=re.search(r'Курс валют в касі банку станом на (\d{2}\.\d{2}\.\d{4})\s*-\s*(Головний офіс,\s*м\.\s*Київ,.*?)\s+Валюти\s+Купівля\s+Продаж\s+НБУ\s+(.*?)\s+Курс конвертації по карткам',page.text,re.I)
    if not m:raise ValueError('Kyiv head office cash table missing')
    quotes=[]
    for code,name in [('USD','Долар США'),('EUR','Євро'),('GBP','(?:Англійський )?Фунт Стерлінгів')]:
        q=re.search(name+r'\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')\s+'+NEW_RATE+r'(?=\s|$)',m[3],re.I)
        if q:quotes.append((code,q[1],q[2]))
    if not {'USD','EUR'}.issubset({x[0] for x in quotes}):raise ValueError('Incomplete cash table')
    return local_rows('clearing','Київ',m[2],quotes,checked,date_at(m[1],checked),'date')
def bis_page(page,checked,city,url):
    heading='Курс валют в місті '+city
    if not any(norm(h)==norm(heading) for h in page.headings):raise ValueError('City heading mismatch')
    m=re.search(re.escape(heading)+r'\s+(\d{2}\.\d{2}\.\d{4}).*?Комерційний Курс\s+Курс для Карткових рахунків\s+Курс НБУ\s+Купівля\s+Продаж\s+(.*?)\s+Купівля\s+Продаж',page.text,re.I)
    if not m:raise ValueError('Commercial city table missing')
    pairs=re.findall(r'\b(USD|EUR|PLN|GBP)\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')(?=\s|$)',m[2]);published=date_at(m[1],checked)
    result=local_rows('bizbank',city,'Комерційний курс міста (не окрема каса)',pairs,checked,published,'date','city')
    if not {'USD','EUR'}.issubset({r['currency'] for r in result}):raise ValueError('Incomplete city table')
    for r in result:r['source']=url
    return result
def discover_bis(page):
    out={}
    for href,title in page.links:
        m=re.fullmatch(r'Курс валют\s+(.+)',title,re.I)
        if not m:continue
        city=NAMES.get(norm(m[1]));url=urljoin(SOURCES['bizbank'],href);u=urlparse(url)
        if city and u.scheme=='https' and u.hostname=='www.bisbank.com.ua' and re.fullmatch(r'/kurs-valyut/[a-z-]+/',u.path) and not u.query and not u.fragment:out[city]=url
    return out
def bizbank(checked):
    discovered=discover_bis(fetch(SOURCES['bizbank']));BIS_URLS.update(discovered)
    if not discovered:raise ValueError('No official city links')
    out=[];errors={}
    for city,url in discovered.items():
        try:out.extend(bis_page(fetch(url),checked,city,url))
        except Exception as e:
            errors[city]=str(e)
            if re.search(r'HTTP (401|403|429)|robots.txt',str(e)):break
    if not out:raise ValueError('No city quotes: '+str(errors))
    return out,errors

NAMA_LOC={'Дніпро':'Дніпрі','Житомир':'Житомирі','Запоріжжя':'Запоріжжі','Івано-Франківськ':'Івано-Франківську','Кам’янське':"Кам'янському",'Київ':'Києві','Кременчук':'Кременчуці','Львів':'Львові','Одеса':'Одесі','Полтава':'Полтаві','Ужгород':'Ужгороді','Хмельницький':'Хмельницькому','Чернівці':'Чернівцях'}
MONTHS='січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня'.split()
def nama_page(page,checked,city):
    if not any(norm(h)==norm('Курс валют у '+NAMA_LOC[city]) or norm(h)==norm('Курс валют в '+NAMA_LOC[city]) for h in page.headings):raise ValueError('City heading mismatch')
    m=re.search(r'Курс оновлено:\s*(\d{1,2})\s+([а-яіїє]+)\s+(\d{4}),\s*(\d{2}:\d{2})',page.text,re.I)
    if not m:raise ValueError('Missing published time')
    published=date_at(f'{m[1]}.{MONTHS.index(m[2].lower())+1}.{m[3]} {m[4]}',checked,'%d.%m.%Y %H:%M')
    out=[]
    for q in re.finditer(r'\b(USD|EUR|PLN|GBP)\s*/\s*UAH\s+Купівля\s+('+NEW_RATE+r')\s+Продаж\s+('+NEW_RATE+r')',page.text[:m.start()]):
        r=row(city,'namomente','exchange','Курс мережі у місті',q[1],q[2],q[3],NAMA_URLS[city],checked,published)
        if r:r.update(scope='city',publishedPrecision='minute',providerName='Namomenti');out.append(r)
    if not out or len({r['currency'] for r in out})!=len(out):raise ValueError('Missing or ambiguous cash quotes')
    return out

def namomente(checked):
    out=[];errors={}
    def one(city):
        try:return city,nama_page(fetch(NAMA_URLS[city]),checked,city),None
        except Exception as e:return city,[],str(e)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for city,rows,error in pool.map(one,NAMA_URLS):
            out.extend(rows)
            if error:errors[city]=error
    if not out:raise ValueError(str(errors))
    return out,errors

def kit_page(page,checked):
    # The source combines retail and wholesale in its raw HTML. Only accept a
    # uniquely labelled retail-only table; never guess which duplicate is retail.
    text=page.text
    m=re.search(r'Роздріб\s+(\d{2}/\d{2}/\d{4})\s+Покупка\s+Продаж\s+Оновлено\s+(.*?)(?:\s+Опт\b|\s+Розгорнути|$)',text,re.S)
    if not m:raise ValueError('Retail table not independently identifiable')
    prefix=text[:m.start()]; city=next((c for c in REGIONS if re.search(r'(?<!\w)'+re.escape(c)+r'\s+'+re.escape(c)+r'(?=\s)',prefix)),None)
    if not city:raise ValueError('Selected city not verified')
    out=[]
    for q in re.finditer(r'\b(USD|EUR|PLN|GBP)\s+('+RATE+r')\s+('+RATE+r')\s+(\d{2}:\d{2})',m[2]):
        published=date_at(m[1]+' '+q[4],checked,'%d/%m/%Y %H:%M')
        r=row(city,'kit-group','exchange','Курс мережі у місті',q[1],q[2],q[3],SOURCES['kit-group'],checked,published)
        if r:r.update(scope='city',publishedPrecision='minute',providerName='КИТ Group');out.append(r)
    if not out or len({r['currency'] for r in out})!=len(out):raise ValueError('Missing or ambiguous retail quotes')
    return out

def write(name,value):
    ROOT.mkdir(exist_ok=True);p=ROOT/name;tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');tmp.replace(p)
def main():
    checked=now();oldpath=ROOT/'cities.json';old=json.loads(oldpath.read_text(encoding='utf-8')) if oldpath.exists() else {'data':{}}
    # Existing BIS records are accepted only from validated canonical city paths; all other providers retain exact URL allowlist.
    for rows in old['data'].values():
        for r in rows:
            if r.get('provider')=='bizbank' and r.get('settlement') in REGIONS and re.fullmatch(r'https://www\.bisbank\.com\.ua/kurs-valyut/[a-z-]+/',r.get('source','')):BIS_URLS[r['settlement']]=r['source']
    prev=[r for rows in old['data'].values() for r in rows if allowed(r)];out=[];status={};tasks={}
    def attempt(key,fn):
        try:
            result=fn();rows,details=result if isinstance(result,tuple) else (result,{})
            return key,rows,None,details
        except Exception as e:return key,[],str(e),{}
    tasks['piraeus']=lambda:piraeus(fetch(PIR),checked)
    tasks['poltava']=lambda:poltava(fetch(POL),checked)
    for provider,parser in [('accord',accord),('mtb',mtb),('polikom',polikom),('radabank',radabank),('kredo',kredo),('clearing',clearing)]:
        tasks[provider]=lambda provider=provider,parser=parser:parser(fetch(SOURCES[provider]),checked)
    tasks['bizbank']=lambda:bizbank(checked)
    tasks['namomente']=lambda:namomente(checked)
    tasks['kit-group']=lambda:kit_page(fetch(SOURCES['kit-group']),checked)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for key,rows,error,details in ex.map(lambda kv:attempt(*kv),tasks.items()):
            status[key]={'status':'error','reason':error,'source':SOURCES[key]} if error else {'status':'updated','rows':len(rows),'source':SOURCES[key],'settlements':sorted({r['settlement'] for r in rows})}
            if details:status[key]['cityErrors']=details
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
    p=Page('<h4>Курси головного офісу</h4><div>м. Полтава, вул. Пилипа Орлика, 40-а</div><p>02.12.2026</p><table><tr><th>Напрям</th><th>Купівля</th><th>Продаж</th></tr><tr><td>USD - UAH</td><td>45.10</td><td>45.40</td></tr><tr><td>PLN - UAH</td><td>11.00</td><td>11.15</td></tr></table><h4>Курси АТ Полтава-банк</h4><p>USD - UAH 40.00 40.10</p>')
    r=poltava(p,checked);assert len(r)==2 and r[0]['settlement']=='Полтава' and r[0]['buy']==45.10 and r[0]['publishedPrecision']=='date'
    assert allowed(r[0]) and not allowed({**r[0],'source':'https://example.com/'}) and not allowed({**r[0],'provider':'unknown'})
    for bad in [Page(p.text.replace('м. Полтава','м. Київ')),Page(p.text.replace('02.12.2026','02.11.2026')),Page(p.text.replace('Курси головного офісу','Курси онлайн'))]:
        try:poltava(bad,checked)
        except ValueError:pass
        else:raise AssertionError('invalid location/date/section accepted')
    fixtures=[
        (polikom,'Курс валют для готівкових операцій від 02.12.2026 Дійсний за адресою: м. Чернігів, проспект Перемоги, 39 Валюта Купівля Продаж USD 44,75 45,60 EUR 49,25 50,20 PLN 10,85 11,50 Курс валют для карткових операцій USD 40 41','Чернігів',44.75),
        (accord,'Офіційний курс гривні щодо іноземних валют в касах Акордбанку Оновлено 02.12.2026 16:55 Код валюти Валюта Курс купівлі Курс продажу USD Долар США 45,12 45,45 EUR Євро 49,05 49,65 Зазначені курси валют встановлені для відділення №9, що знаходиться за юридичною адресою Головного Банку (м. Київ, вул. Стеценка, буд. 6).','Київ',45.12),
        (mtb,'Дані курси встановлені для Центрального відділення ПАТ «МТБ БАНК" в м. Одеса. В інших відділеннях банку курси валют можуть відрізнятися. Купівля Продаж USD 45.00 UAH EUR 49.00 UAH GBP 58.50 UAH MDL 2.35 UAH USD 45.50 UAH EUR 49.60 UAH GBP 59.50 UAH MDL 2.55 UAH Офіційний курс гривні','Одеса',45),
        (radabank,'Банк Банк RB24 Конвертацiя БПК Зливки НБУ Метали НБУ Купівля Продаж USD 45.05 45.65 EUR 48.85 49.45 PLN 11 11.2 Дивитись бiльше * Курси валют Головного Банку (Дніпро, вул. В. Мономаха, 5)','Дніпро',45.05),
        (kredo,'Станом на 03 грудня 2026 Всі курси валют Код валюти Назва валюти Продаж Купівля Номінал 840 USD Долар США 45.53 45.01 1 978 EUR Євро 49.31 48.76 1 985 PLN Польський злотий 11.17 10.91 1 826 GBP Фунт стерлінгів 0 0 1 Тут вказано комерційні курси Кредобанку у відділеннях м. Львів','Львів',45.01),
    ]
    for parser,html,city,buy in fixtures:
        r=parser(Page(html),checked);assert r[0]['settlement']==city and r[0]['buy']==buy and allowed(r[0]),parser.__name__
        try:parser(Page(html.replace(city,'Інше місто')),checked)
        except ValueError:pass
        else:raise AssertionError('Unverified city accepted: '+parser.__name__)
    q=clearing(Page('Курс валют в касі банку станом на 03.12.2026 - Головний офіс, м. Київ, вул. Борисоглібська, 5-A Валюти Купівля Продаж НБУ Долар США 45.00 45.50 45.20 Євро 49.00 49.60 49.25 Курс конвертації по карткам'),checked);assert q[0]['buy']==45 and allowed(q[0])
    q=bis_page(Page('<h1>Курс валют в місті Полтава</h1> 03.12.2026 Комерційний Курс Курс для Карткових рахунків Курс НБУ Купівля Продаж USD 45.00 45.50 EUR 49.00 49.60 EUR/USD 1.09 1.10 Купівля Продаж USD 40 60'),checked,'Полтава',BIS_URLS['Полтава']);assert len(q)==2 and q[0]['buy']==45 and allowed(q[0]);assert discover_bis(Page('<a href="/kurs-valyut/poltava/">Курс валют Полтава</a>'))=={'Полтава':BIS_URLS['Полтава']}
    assert not robots_allowed('User-agent: *\nDisallow: /',PIR)
    assert not robots_allowed('User-agent: *\nDisallow: /*.pdf$\nAllow: /','https://example.com/file.pdf')
    q=nama_page(Page('<h1>Курс валют у Дніпрі</h1> USD /UAH Купівля 44.80 Продаж 45.15 EUR /UAH Купівля 48.45 Продаж 48.80 PLN /UAH Купівля 10.65 Продаж 10.90 Курс оновлено: 02 грудня 2026, 23:00'),checked,'Дніпро');assert len(q)==3 and allowed(q[0]) and q[0]['kind']=='exchange'
    q=kit_page(Page('Харків Харків Дніпро Роздріб 02/12/2026 Покупка Продаж Оновлено USD 44.00 45.70 11:22 GBP 56.00 58.50 10:10 Опт USD 44.80 45.50 11:22'),checked);assert len(q)==2 and allowed(q[0])
    try:kit_page(Page('Харків Харків Дніпро Роздріб Опт 02/12/2026 Покупка Продаж Оновлено USD 44.00 45.70 11:22'),checked)
    except ValueError:pass
    else:raise AssertionError('Mixed retail and wholesale accepted')
    print('City parser self-test passed (11 sources)')
if __name__=='__main__':test() if '--self-test' in sys.argv else main()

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
POLTAVA_OFFICES = {
    'x-change': 'https://x-change-x.com/poltava/',
    'kyt-poltava': 'https://kyt-obmin.pl.ua/',
    'obmen-pl': 'https://obmen.pl.ua/',
}
SOURCES['komin'] = 'https://cib.com.ua/uk/converter-valut'
HOSTS.add('cib.com.ua')
SOURCES.update(POLTAVA_OFFICES)
HOSTS.update(urlparse(u).hostname for u in POLTAVA_OFFICES.values())

def norm(s): return unicodedata.normalize('NFC',s).replace('’',"'").replace('ʼ',"'").strip().casefold()
NAMES={norm(k):k for k in REGIONS}
def iso(dt): return dt.astimezone(timezone.utc).isoformat(timespec='seconds')
def now(): return datetime.now(timezone.utc)
class Page(HTMLParser):
    def __init__(self,html):
        super().__init__(convert_charrefs=True);self.parts=[];self.links=[];self.headings=[];self.skip=0;self.anchor=None;self.heading=None;self.html=html;self.feed(html)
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
        page=Page(r.read(5_000_000).decode(r.headers.get_content_charset() or 'utf-8',errors='replace'));page.final_url=r.geturl();return page

def allowed(r):
    if r.get('provider') in CITY_ROUTES:
        cfg=CITY_ROUTES[r['provider']]
        return (r.get('source')==cfg['url'] and r.get('settlement')==cfg['city'] and r.get('city')==REGIONS[cfg['city']]
                and r.get('kind')=='exchange' and r.get('rateType')=='cash'
                and (cfg['mode']!='kyt' or r.get('wholesale') is True))
    if r.get('provider') == 'komin':
        return False 
    expected=SOURCES.get(r.get('provider'))
    source=r.get('source','')
    same=source==expected or (r.get('provider')=='bizbank' and source in BIS_URLS.values())
    if r.get('provider') in POLTAVA_OFFICES:
        return (source == expected and r.get('city') == 'poltava' and r.get('settlement') == 'Полтава'
                and r.get('kind') == 'exchange' and r.get('rateType') == 'cash'
                and (r['provider'] != 'kyt-poltava' or r.get('wholesale') is True))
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

BIS_SLUGS={'Київ':'kyyiv','Полтава':'poltava'}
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

def poltava_office(page, checked, provider):
    """Only explicit Poltava prices. Keep each desk and wholesale terms separate."""
    url = POLTAVA_OFFICES[provider]
    out = {}
    def add(name, address, currency, bid, ask, date=None, minimum=None):
        if currency not in ('USD', 'EUR', 'PLN', 'GBP'):
            return
        rec = row('Полтава', provider, 'exchange', address, currency, str(bid), str(ask), url, checked, date)
        if not rec:
            return
        rec.update(providerName=name, scope='branch', address=address)
        if date:
            rec['publishedPrecision'] = 'day'
        if minimum is not None:
            rec.update(wholesale=True, minimumAmount=minimum, onlineBooking=True)
        key = address, currency
        if key in out:
            raise ValueError('Ambiguous Poltava price')
        out[key] = rec

    if provider == 'kyt-poltava':
        # Read the same public desk prices as the page, never execute embedded JS.
        match = re.search(r"""WUJS\.Load\(\s*['"]app-container['"]\s*,\s*""", page.html)
        if not match:
            raise ValueError('Missing KIT data')
        obj, _ = json.JSONDecoder().raw_decode(page.html[match.end():])
        if obj['kit_region']['regionName'] != 'Полтава' or obj['office']['officeSaleMode'] != 'opt':
            raise ValueError('Unexpected KIT city or sale mode')
        desks = {}
        for d in obj['desks']:
            label = d['deskName']
            if not re.search(r'\bПолтава\b', label):
                continue
            address = d['deskAddress'].strip()
            detail = re.search(r'\(([^()]+)\)', label)
            if detail and detail[1].startswith(address):
                address = detail[1]
            if address:
                desks[d['deskID']] = address
        for rate in obj['rates']:
            desk = rate.get('deskID')
            if desk is None or desk not in desks or rate['currencyQuoted'] != 'UAH' or not rate['pairIsPublic']:
                continue
            minimum = float(rate['currencyAmountOpt'])
            if not 0 < minimum <= 1000000:
                raise ValueError('Missing KIT threshold')
            add('КИТ Group', desks[desk], rate['currencyBase'], rate['rateBidOpt'], rate['rateAskOpt'], minimum=minimum)
    else:
        text = page.text
        if provider == 'x-change':
            name = 'X-Change'
            location = re.search(r'Полтава Адреса: (вул\. [^()]{1,80}?, (?:б\. )?\d+[а-яА-Я/0-9]*)\s', text)
            head = re.search(r'Курс валют у місті Полтава На (\d{2}\.\d{2}\.\d{4}) Валюта Купівля Продаж ', text)
        else:
            name = 'Obmen.pl.ua'
            location = re.search(r'Актуальні курси валют «[^»]+» (.{3,85}?) в Полтаві на ', text)
            head = re.search(r'в Полтаві на (\d{2}\.\d{2}\.\d{4}) Купівля Продаж ', text)
        if not head or not location:
            raise ValueError('Missing Poltava cash table or address')
        date = date_at(head[1], checked)
        prices = re.compile(r'([A-Z]{3})\s*/\s*[A-Z]{3}\s+('+NEW_RATE+r')\s+('+NEW_RATE+r')(?=\s|$)', re.I)
        pos = head.end()
        while (q := prices.match(text, pos)):
            if re.match(r'[A-Z]{3}\s*/\s*UAH\b', q[0], re.I):
                add(name, location[1], q[1].upper(), q[2], q[3], date)
            pos = q.end() + 1
    if not out:
        raise ValueError('No valid Poltava UAH prices')
    return list(out.values())

def komin_reference(page, checked):
    """COMINBANK explicitly warns that actual branch rates can differ."""
    date = re.search(r'Актуальний курс валют на (\d{2}\.\d{2}\.\d{4})', page.text)
    cash = re.search(r"""\bid=["']cashBlock["'](.*?)\bid=["']cardBlock["']""", page.html, re.S)
    if not date or not cash:
        raise ValueError('Missing COMINBANK date or cash table')
    published = date_at(date[1], checked)
    rates = {}
    for code,bid,ask in re.findall(r'\b(USD|EUR|PLN|GBP)/UAH\s+('+NEW_RATE+r')\s*/\s*('+NEW_RATE+r')(?=\s|$)', Page(cash[1]).text):
        buy, sell = float(bid.replace(',', '.')), float(ask.replace(',', '.'))
        low, high = {'USD':(10,150),'EUR':(10,180),'GBP':(10,200),'PLN':(1,50)}[code]
        if code in rates or not (low <= buy <= sell <= high and sell/buy <= 1.3):
            raise ValueError('Ambiguous COMINBANK cash rates')
        rates[code] = {'buy':buy, 'sell':sell}
    if not rates:
        raise ValueError('No COMINBANK cash rates')
    return dict(provider='komin', bankMfo='322540', scope='national', rateType='cash',
                source=SOURCES['komin'], publishedDate=date[1], checkedAt=iso(checked), rates=rates)

def write(name,value):
    ROOT.mkdir(exist_ok=True);p=ROOT/name;tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');tmp.replace(p)

CITY_SOURCES = [{'id': 'obmenka-11',
  'url': 'https://www.obmenka.kharkiv.ua/uk/home/',
  'name': 'Оптимальний курс',
  'city': 'Харків',
  'cityProof': 'Обмін Валют Харків',
  'table': '(?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Купівля Продаж (?P<rates>.*?)\\s+\\* Курс',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'condition': 'terms'},
 {'id': 'obmenka-12',
  'url': 'https://obmenka.sumy.ua/',
  'name': 'Obminka Sumy',
  'city': 'Суми',
  'cityProof': 'Обмін валют у Сумах',
  'table': 'Курси оновлено (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} о \\d{2}:\\d{2}) До гривні Купівля Продаж (?P<rates>.*?) Крос-курси',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+[А-Яа-яІіЇїЄєҐґ '
         ']{2,24}\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns'},
 {'id': 'obmen-valut-9',
  'url': 'https://obmen-valut.kharkov.ua/',
  'name': 'Під Градусником',
  'city': 'Харків',
  'cityProof': 'Обмін валют у Харкові',
  'table': 'Оновлено: (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}).*?Мінімальна комісія (?P<rates>.*?) Вигідний обмін',
  'row': '(?<!\\w)(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s*/\\s*(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+\\+0\\.12%',
  'mode': 'columns',
  'condition': 'terms',
  'fee': 0.12},
 {'id': 'thebitok-14',
  'url': 'https://thebitok.com/',
  'name': 'TheBitok',
  'city': 'Біла Церква',
  'cityProof': 'Обмін валют у Білій Церкві',
  'table': 'Купівля Продаж Валюта Купівля Продаж (?P<rates>.*?) Обмін валют у Білій Церкві',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)(?: від 1 000 '
         '[\\$€])?\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'tiers',
  'minimum': {'USD': 1000, 'EUR': 1000},
  'condition': 'terms'},
 {'id': 'obmen-20',
  'url': 'https://www.obmen.zp.ua/',
  'name': 'Obmen ZP',
  'city': 'Запоріжжя',
  'cityProof': 'Обмін валют у Запоріжжі',
  'table': 'Оновлено · (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) \\(Київ\\) Валюта Пункт купує Пункт продає (?P<rates>.*?) '
           'Запитати оптовий курс',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?:Долар США · новий зразок|Євро|Польський '
         'злотий)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'condition': 'terms'},
 {'id': 'grand-24',
  'url': 'https://grand.volyn.ua/',
  'name': 'Grand Volyn',
  'city': 'Луцьк',
  'cityProof': 'Обмін Валют у Луцьку',
  'table': '(?P<date>\\d{1,2} [А-Яа-яіїєІЇЄ]+ \\d{4})(?: Курс у відділенні може відрізнятися)? Курси Нацбанку купівля продаж '
           '(?P<rates>.*?) Крос-курс',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'address': 'пр. Волі, 42',
  'condition': 'terms'},
 {'id': 'luchesk-26',
  'url': 'https://luchesk.lutsk.ua/',
  'name': 'Luchesk',
  'city': 'Луцьк',
  'cityProof': 'Обмін Валют у Луцьку',
  'table': '(?P<date>\\d{1,2} [А-Яа-яіїєІЇЄ]+ \\d{4})(?: Курс у відділенні може відрізнятися)? Курси Нацбанку купівля продаж '
           '(?P<rates>.*?) Крос-курс',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'address': 'пр. Відродження',
  'condition': 'terms'},
 {'id': 'salut-25',
  'url': 'https://salut.exchange/',
  'name': 'SALUT',
  'city': 'Луцьк',
  'cityProof': 'м\\.Луцьк',
  'table': '(?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) Валюта Купівля Продаж (?P<rates>.*?) На сайті вказані оптові курси',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'minimum': {'USD': 1000, 'EUR': 1000, 'PLN': 2000},
  'condition': 'terms'},
 {'id': 'gost-29',
  'url': 'https://gost.lutsk.ua/',
  'name': 'Gost',
  'city': 'Луцьк',
  'cityProof': 'Обмін Валют у Луцьку',
  'table': 'Курс на сайті відповідає оптовим курсам від: \\$ - 1000, € - 1000, Zlt - 2000 Курси Нацбанку купівля продаж '
           '(?P<rates>.*?) Крос-курс',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'minimum': {'USD': 1000, 'EUR': 1000, 'PLN': 2000},
  'condition': 'terms',
  'address': 'пр. Соборності, 11л'},
 {'id': 'obminka-30',
  'url': 'https://obminka.lutsk.ua/',
  'name': 'OBMINKA',
  'city': 'Луцьк',
  'cityProof': 'Курс валют ТЦ "Салют" OBMINKA',
  'table': '(?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) \\(ТЦ "Салют"\\)',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'condition': 'terms'},
 {'id': 'miniai-28',
  'url': 'https://miniai.com.ua/',
  'name': 'MINIAI',
  'city': 'Луцьк',
  'cityProof': 'MINIAI - Обмін валют',
  'table': 'Курс валют станом на (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) Оптовий курс від 2000.*?Валюта Купівля Продаж '
           '(?P<rates>.*?) Інформація щодо курсу',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'condition': 'wholesale-units-unknown',
  'address': 'Проспект Соборності 45'},
 {'id': 'rdfexchange-36',
  'url': 'https://rdfexchange.cv.ua/',
  'name': 'RDF Exchange',
  'city': 'Чернівці',
  'cityProof': 'Курс валют у Чернівцях',
  'table': 'Готівковий курс до 1 000 USD · (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} о \\d{2}:\\d{2}) (?P<rates>.*?) Курс долара',
  'row': '(?<!\\w)(?P<code>USD|EUR|PLN|GBP) · Ви здаєте — (?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?) грн · Ви купуєте — '
         '(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?) грн',
  'mode': 'columns',
  'address': 'вул. Садова, 22',
  'condition': 'terms'},
 {'id': 'cash47-38',
  'url': 'https://cash47.com.ua/',
  'name': 'Cash47',
  'city': 'Мукачево',
  'cityProof': 'Cash47 — Обмін валют Мукачево',
  'table': 'Оновлено (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} о \\d{2}:\\d{2}).*?Валюта Купівля Продаж Спред (?P<rates>.*?) Без гривні '
           'посередині',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+[А-Яа-яІіЇїЄєҐґ '
         ']{2,26}\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'columns',
  'condition': 'terms'},
 {'id': 'kyt-kyt-obmin-kh-ua',
  'city': 'Харків',
  'url': 'https://kyt-obmin.kh.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Харьков']},
 {'id': 'kyt-kyt-obmin-bc-com-ua',
  'city': 'Біла Церква',
  'url': 'https://kyt-obmin-bc.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Белая Церковь']},
 {'id': 'kyt-obmenka-vinnica-ua',
  'city': 'Вінниця',
  'url': 'https://kyt-obmin.vn.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Винница']},
 {'id': 'kyt-kyt-obmin-gluhiv-com-ua',
  'city': 'Глухів',
  'url': 'https://kyt-obmin-glh.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Глухов']},
 {'id': 'kyt-obmen-dp-ua',
  'city': 'Дніпро',
  'url': 'https://kyt-obmin.dp.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Днепр']},
 {'id': 'kyt-obmin-zt-ua', 'city': 'Житомир', 'url': 'https://kyt-obmin.zt.ua/', 'name': 'КИТ Group', 'mode': 'kyt', 'aliases': []},
 {'id': 'kyt-obmen-zaporizhzhe-ua',
  'city': 'Запоріжжя',
  'url': 'https://kyt-obmin.zp.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Запорожье']},
 {'id': 'kyt-kyt-obmin-zviahel-com-ua',
  'city': 'Звягель',
  'url': 'https://kyt-obmin-zvh.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': []},
 {'id': 'kyt-obmin24-if-ua',
  'city': 'Івано-Франківськ',
  'url': 'https://kyt-obmin.if.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Ивано-Франковск']},
 {'id': 'kyt-kyt-obmin-irpn-com-ua',
  'city': 'Ірпінь',
  'url': 'https://kyt-obmin-irpn.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Ирпень']},
 {'id': 'kyt-kyt-obmin-kamianske-com-ua',
  'city': 'Кам’янське',
  'url': 'https://kyt-obmin-kmn.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Каменское']},
 {'id': 'kyt-obmenka24-kiev-ua',
  'city': 'Київ',
  'url': 'https://obmenka24.kiev.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Киев']},
 {'id': 'kyt-obmenka-kremen-com-ua',
  'city': 'Кременчук',
  'url': 'https://kyt-obmin-krm.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Кременчуг']},
 {'id': 'kyt-obmenkr-com-ua',
  'city': 'Кривий Ріг',
  'url': 'https://kyt-obmin-kr.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Кривой Рог']},
 {'id': 'kyt-obmenka24-kr-ua',
  'city': 'Кропивницький',
  'url': 'https://kyt-obmin.kr.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Кропивницкий']},
 {'id': 'kyt-obmin-lutsk-ua',
  'city': 'Луцьк',
  'url': 'https://kyt-obmin.lt.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Луцк']},
 {'id': 'kyt-obmen-lviv-ua',
  'city': 'Львів',
  'url': 'https://kyt-obmin.lviv.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Львов']},
 {'id': 'kyt-obmenka24-mk-ua',
  'city': 'Миколаїв',
  'url': 'https://kyt-obmin.mk.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Николаев']},
 {'id': 'kyt-kyt-obmin-mukachevo-com-ua',
  'city': 'Мукачево',
  'url': 'https://kyt-obmin-mkc.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Мукачево']},
 {'id': 'kyt-obmenka-od-ua',
  'city': 'Одеса',
  'url': 'https://kyt-obmin.od.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Одесса']},
 {'id': 'kyt-obmin-rivne-ua',
  'city': 'Рівне',
  'url': 'https://kyt-obmin.rv.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Ровно']},
 {'id': 'kyt-kyt-obmin-romny-com-ua',
  'city': 'Ромни',
  'url': 'https://kyt-obmin-rmn.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': []},
 {'id': 'kyt-obmenka24-sm-ua', 'city': 'Суми', 'url': 'https://kyt-obmin.sm.ua/', 'name': 'КИТ Group', 'mode': 'kyt', 'aliases': []},
 {'id': 'kyt-obmin-te-ua',
  'city': 'Тернопіль',
  'url': 'https://kyt-obmin.te.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Тернопiль']},
 {'id': 'kyt-obmin-uzhgorod-ua',
  'city': 'Ужгород',
  'url': 'https://kyt-obmin.uz.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Ужгород']},
 {'id': 'kyt-kyt-obmin-uman-com-ua',
  'city': 'Умань',
  'url': 'https://kyt-obmin-uman.com.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Умань']},
 {'id': 'kyt-obmin-khmelnitskiy-ua',
  'city': 'Хмельницький',
  'url': 'https://kyt-obmin.km.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Хмельницкий']},
 {'id': 'kyt-obmin24-ck-ua', 'city': 'Черкаси', 'url': 'https://kyt-obmin.ck.ua/', 'name': 'КИТ Group', 'mode': 'kyt', 'aliases': []},
 {'id': 'kyt-obmenka-cn-ua',
  'city': 'Чернігів',
  'url': 'https://kyt-obmin.cn.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Чернигов']},
 {'id': 'kyt-obmin-chernivtsi-ua',
  'city': 'Чернівці',
  'url': 'https://kyt-obmin.cv.ua/',
  'name': 'КИТ Group',
  'mode': 'kyt',
  'aliases': ['Черновцы']},
 {'id': 'x-change-kropyvnytskyi',
  'city': 'Кропивницький',
  'url': 'https://x-change-x.com/kropyvnytskyi/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Кропивницький',
  'table': 'Курс валют у місті Кропивницький На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі '
           'валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-kyiv',
  'city': 'Київ',
  'url': 'https://x-change-x.com/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Київ',
  'table': 'Курс валют у місті Київ На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-zhytomyr',
  'city': 'Житомир',
  'url': 'https://x-change-x.com/zhytomyr/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Житомир',
  'table': 'Курс валют у місті Житомир На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-vinnitsa',
  'city': 'Вінниця',
  'url': 'https://x-change-x.com/vinnitsa/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Вінниця',
  'table': 'Курс валют у місті Вінниця На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-chernivtsi',
  'city': 'Чернівці',
  'url': 'https://x-change-x.com/chernivtsi/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Чернівці',
  'table': 'Курс валют у місті Чернівці На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі '
           'валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-khmelnytskyi',
  'city': 'Хмельницький',
  'url': 'https://x-change-x.com/khmelnytskyi/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Хмельницький',
  'table': 'Курс валют у місті Хмельницький На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі '
           'валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-ternopil',
  'city': 'Тернопіль',
  'url': 'https://x-change-x.com/ternopil/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Тернопіль',
  'table': 'Курс валют у місті Тернопіль На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі '
           'валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'x-change-rivne',
  'city': 'Рівне',
  'url': 'https://x-change-x.com/rivne/',
  'name': 'X-Change',
  'cityProof': 'Курс валют у місті Рівне',
  'table': 'Курс валют у місті Рівне На (?P<date>\\d{2}\\.\\d{2}\\.\\d{4}) Валюта Купівля Продаж (?P<rates>.*?) Побачити усі валюти',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)/UAH\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)(?=\\s|$)',
  'mode': 'xchange'},
 {'id': 'ifs-kyiv',
  'city': 'Київ',
  'url': 'https://obminvalut.com.ua/',
  'name': 'IFS',
  'cityProof': 'Обмін валют Київ',
  'table': 'Актуальні курси валют .*?Валюта Купівля Продаж Бронювання курсу (?P<rates>.*?)Останнє оновлення:',
  'row': '(?<!\\w)(?P<code>USD|EUR|PLN|GBP) Купівля (?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?) Продаж (?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)',
  'mode': 'columns',
  'condition': 'booking'},
 {'id': 'ifs-lviv',
  'city': 'Львів',
  'url': 'https://obminvalut.com.ua/lviv/',
  'name': 'IFS',
  'cityProof': 'Обмін валют Львів',
  'table': 'Актуальні курси валют .*?Валюта Купівля Продаж Бронювання курсу (?P<rates>.*?)Останнє оновлення:',
  'row': '(?<!\\w)(?P<code>USD|EUR|PLN|GBP) Купівля (?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?) Продаж (?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?)',
  'mode': 'columns',
  'condition': 'booking'},
 {'id': 'garant-kyiv',
  'city': 'Київ',
  'url': 'https://garant.money/uk-UA/gorod-kursov-valiut/kyiv',
  'name': 'GARANT',
  'mode': 'garant',
  'cityHeading': 'Обмін валюти в Києві',
  'cityProof': 'Курс валют',
  'table': 'Кращий курс від 3000 Оновлено (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) Валюта Адреса каси Купівля Адреса каси '
           'Продаж Мінімальна сума (?P<rates>.*?)$',
  'row': ''},
 {'id': 'garant-irpin',
  'city': 'Ірпінь',
  'url': 'https://garant.money/uk-UA/gorod-kursov-valiut/irpen',
  'name': 'GARANT',
  'mode': 'garant',
  'cityHeading': 'Обмін валюти в Ірпіні',
  'cityProof': 'Курс валют',
  'table': 'Кращий курс від 3000 Оновлено (?P<date>\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) Валюта Адреса каси Купівля Адреса каси '
           'Продаж Мінімальна сума (?P<rates>.*?)$',
  'row': ''},
 {'id': 'topobmin-if',
  'city': 'Івано-Франківськ',
  'url': 'https://topobmin.com/',
  'name': 'TopObmin',
  'mode': 'columns',
  'cityProof': 'Курс валют (?:в )?Івано-Франківськ(?:у)? сьогодні',
  'table': 'Перейдіть на вкладку "Оптовий курс"\\..*?Валюта Купівля Продаж Заявка (?P<rates>.*?) Перейдіть на вкладку "Оптовий '
           'курс"\\.',
  'row': '(?<![\\w/])(?P<code>USD|EUR|PLN|GBP)\\s+(?P<buy>\\d{1,3}(?:[.,]\\d{1,4})?)\\s+(?P<sell>\\d{1,3}(?:[.,]\\d{1,4})?) Заявка',
  'condition': 'terms'},
 {'id': 'obmenka-kharkov',
  'city': 'Харків',
  'url': 'https://kharkov.obmenka.ua/',
  'name': 'Обменка Харків',
  'mode': 'columns',
  'cityProof': 'Обменка Харьков, пл\\.Розы Люксембург',
  'table': 'Купівля Продаж (?P<rates>UAH BTC .*?) EUR (?:UAH|USD) December',
  'row': '(?<![\\w/])(?P<code>USD|EUR|GBP|PLN) UAH (?P<buy>\\d+) \\.(?P<bfrac>\\d+) (?P<sell>\\d+) \\.(?P<sfrac>\\d+)',
  'condition': 'terms'}]
CITY_ROUTES = {r['id']: r for r in CITY_SOURCES}
SOURCES.update({k:r['url'] for k,r in CITY_ROUTES.items()})
HOSTS.update(urlparse(r['url']).hostname for r in CITY_SOURCES)

CITY_MONTHS={'січня':1,'лютого':2,'березня':3,'квітня':4,'травня':5,'червня':6,'липня':7,'серпня':8,'вересня':9,'жовтня':10,'листопада':11,'грудня':12}
CODES=('USD','EUR','PLN','GBP')
def city_date(value, checked):
    value=value.strip().lower().replace(',',' ').replace(' о ',' ').replace(' — ',' ').strip()
    m=re.fullmatch(r'(\d{1,2})\s+([а-яіїє]+)\s+(\d{4})(?:\s+(\d{2}:\d{2}))?',value)
    if m:
        value=f'{int(m[1]):02d}.{CITY_MONTHS[m[2]]:02d}.{m[3]}'+(' '+m[4] if m[4] else '')
    value=' '.join(value.split())
    return date_at(value, checked, '%d.%m.%Y %H:%M' if ':' in value else '%d.%m.%Y')

def city_network(page,checked,cfg):
    city, url, ident, mode=cfg['city'],cfg['url'],cfg['id'],cfg['mode']
    text=page.text
    if hasattr(page,'final_url'):
        a,b=urlparse(page.final_url),urlparse(url)
        if a.scheme!='https' or a.hostname!=b.hostname or a.path.rstrip('/')!=b.path.rstrip('/') or a.query!=b.query:
            raise ValueError('Unexpected city endpoint redirect')
    out={}
    def add(code,buy,sell,address='',published=None,precision=None,minimum=None,condition=None,fees=None):
        if code not in CODES:return
        branch=address or 'Курс мережі у місті'
        rec=row(city,ident,'exchange',branch,code,str(buy),str(sell),url,checked,published)
        if not rec:return
        rec.update(providerName=cfg['name'],scope='branch' if address else 'city')
        if address:rec['address']=address
        if precision:rec['publishedPrecision']=precision
        if minimum:
            rec.update(wholesale=True,minimumAmount=minimum)
        if condition:rec.update(comparisonExcluded=True,condition=condition)
        if fees is not None:rec.update(comparisonExcluded=True,commissionPercent=fees)
        key=(branch,code)
        if key in out and (out[key]['buy'],out[key]['sell'])!=(rec['buy'],rec['sell']):
            raise ValueError('Ambiguous rate or duplicated price tiers')
        out[key]=rec

    if mode=='kyt':
        match=re.search(r"""WUJS\.Load\(\s*['"]app-container['"]\s*,\s*""",page.html)
        if not match:raise ValueError('No KIT data')
        obj,_=json.JSONDecoder().raw_decode(page.html[match.end():])
        if norm(obj['kit_region']['regionName']) not in {norm(v) for v in [city]+cfg.get('aliases',[])} or obj['office']['officeSaleMode'] not in ('opt','both'):
            raise ValueError('Wrong city or sale mode')
        aliases=[city]+cfg.get('aliases',[])
        for d in obj['desks']:
            label=d['deskName']
            if not any(re.search(r'(?<!\w)'+re.escape(norm(v))+r'(?!\w)',norm(label)) for v in aliases):continue
            address=d['deskAddress'].strip()
            details=re.findall(r'\(([^()]+)\)',label)
            if details and (not address or address in details[-1]):address=details[-1]
            if not address:continue
            for rate in obj['rates']:
                if rate.get('deskID')!=d['deskID'] or rate['currencyQuoted']!='UAH' or not rate['pairIsPublic']:continue
                minimum=float(rate['currencyAmountOpt'])
                if not 0<minimum<=1000000:raise ValueError('Invalid wholesale minimum')
                add(rate['currencyBase'],rate['rateBidOpt'],rate['rateAskOpt'],address,minimum=minimum,condition='booking')
    else:
        if cfg.get('cityHeading') and cfg['cityHeading'] not in page.headings:raise ValueError('City heading mismatch')
        if not re.search(cfg['cityProof'],text[:1800],re.I):
            raise ValueError('City heading missing')
        m=re.search(cfg['table'],text,re.I|re.S)
        if not m:raise ValueError('Expected cash price section missing')
        block=m.group('rates')
        d=m.groupdict().get('date')
        published=city_date(d,checked) if d else None
        precision=('minute' if ':' in d else 'day') if d else None
        if mode=='xchange':
            a=re.search(re.escape(city)+r' Адреса: (вул\. [^()]{1,80}?, (?:б\. )?\d+[а-яА-Я/0-9]*)\s',text)
            address=a[1] if a else ''
        else:address=cfg.get('address','')
        if address and cfg.get('address') and address not in text:
            raise ValueError('Branch address changed')
        if mode in ('columns','xchange'):
            for q in re.finditer(cfg['row'],block,re.I):
                code=q['code'].upper();minima=cfg.get('minimum',{})
                add(code,q['buy']+('.'+q['bfrac'] if q.groupdict().get('bfrac') else ''),q['sell']+('.'+q['sfrac'] if q.groupdict().get('sfrac') else ''),address,published,precision,minima.get(code,minima.get('*')),cfg.get('condition'),cfg.get('fee'))
        elif mode=='tiers':
            for q in re.finditer(cfg['row'],block,re.I):
                code=q['code'].upper()
                add(code,q['buy'],q['sell'],address,published,precision,cfg.get('minimum',{}).get(code),cfg.get('condition'))
        elif mode=='garant':
            for q in re.finditer(r'(?<!\w)(USD|EUR|PLN|GBP) (.{2,180}?) Бронь ('+NEW_RATE+r') Купівля (.{2,180}?) Бронь ('+NEW_RATE+r') Продаж Мінімальна сума від 3 000 \1',block):
                if norm(q[2])==norm(q[4]):
                    add(q[1],q[3],q[5],q[2],published,precision,minimum=3000,condition='booking')
        else:raise ValueError('Unknown source adapter')
    if not out:raise ValueError('No unambiguous UAH cash price')
    return list(out.values())


def main():
    checked=now();oldpath=ROOT/'cities.json';old=json.loads(oldpath.read_text(encoding='utf-8')) if oldpath.exists() else {'data':{}}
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
    for provider in POLTAVA_OFFICES:
        tasks[provider] = lambda provider=provider: poltava_office(fetch(SOURCES[provider]), checked, provider)
    for ident,cfg in CITY_ROUTES.items():
        tasks[ident]=lambda cfg=cfg:city_network(fetch(cfg['url']),checked,cfg)
    tasks['komin'] = lambda: [komin_reference(fetch(SOURCES['komin']), checked)]
    references = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=7) as ex:
        for key,rows,error,details in ex.map(lambda kv:attempt(*kv),tasks.items()):
            if key == 'komin':
                if rows:
                    references[key] = rows[0]
                status[key] = dict(source=SOURCES[key], scope='national', status='error' if error else 'updated',
                                   **({'reason':error} if error else {'rows':len(rows[0]['rates'])}))
                print(key, status[key])
                continue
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
    write('cities.json',{'schemaVersion':1,'bankReferences':references,'updatedAt':iso(checked),'data':data})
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
    sample = Page('Полтава Адреса: вул. Соборності, б. 46 (093) Курс валют у місті Полтава На 03.12.2026 Валюта Купівля Продаж USD/UAH 44 45 EUR/USD 1.05 1.1 PLN/UAH 11 10')
    x = poltava_office(sample, checked, 'x-change')
    assert len(x) == 1 and allowed(x[0]) and not allowed(dict(x[0], city='kyiv'))
    sample = Page('Актуальні курси валют «готель київ» Сінна вулиця, 2/49 в Полтаві на 03.12.2026 Купівля Продаж usd/uah 44,55 45,25')
    assert poltava_office(sample, checked, 'obmen-pl')[0]['buy'] == 44.55
    desk = dict(deskID=1, currencyBase='USD', currencyQuoted='UAH', pairIsPublic=1, currencyAmountOpt='500', rateBidOpt='44', rateAskOpt='45')
    obj = dict(kit_region=dict(regionName='Полтава'), office=dict(officeSaleMode='opt'), desks=[dict(deskID=1, deskName='Полтава', deskAddress='вул. Соборності, 46')], rates=[dict(desk, deskID=None), desk])
    kit = poltava_office(Page("WUJS.Load('app-container', " + json.dumps(obj) + ")"), checked, 'kyt-poltava')
    assert len(kit) == 1 and kit[0]['minimumAmount'] == 500 and kit[0]['wholesale'] and allowed(kit[0])
    html = 'Актуальний курс валют на 03.12.2026 <div id="cashBlock"><b>USD/UAH</b>44.70/45.29</div><div id="cardBlock">USD/UAH 44/46</div>'
    ref = komin_reference(Page(html), checked)
    assert ref['rates']['USD']['sell'] == 45.29 and ref['scope'] == 'national' and not allowed(ref)
    cfg=next(v for v in CITY_SOURCES if v['mode']=='kyt' and v['city']=='Харків')
    obj=dict(kit_region=dict(regionName='Харків'),office=dict(officeSaleMode='opt'),
             desks=[dict(deskID=8,deskName='Харків (вул. Тестова, 1)',deskAddress=''),dict(deskID=9,deskName='Ізюм',deskAddress='вул. Інша, 2')],
             rates=[dict(deskID=i,currencyQuoted='UAH',currencyBase='USD',pairIsPublic=1,currencyAmountOpt='500',rateBidOpt='44.9',rateAskOpt='45.4') for i in (8,9)])
    result=city_network(Page("WUJS.Load('app-container', "+json.dumps(obj)+")"),checked,cfg)
    assert len(result)==1 and result[0]['wholesale'] and result[0]['comparisonExcluded'] and allowed(result[0])
    assert not allowed(dict(result[0],settlement='Київ'))
    obj['kit_region']['regionName']='Київ'
    try:city_network(Page("WUJS.Load('app-container', "+json.dumps(obj)+")"),checked,cfg)
    except ValueError:pass
    else:raise AssertionError('Wrong city accepted')
    print('City parser self-test passed')
if __name__=='__main__':test() if '--self-test' in sys.argv else main()

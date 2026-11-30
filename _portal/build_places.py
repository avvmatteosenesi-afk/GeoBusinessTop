"""Extend the GeoBusiness catalogue from local Overture Places GeoParquet partitions."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re
import unicodedata

import pyarrow.parquet as pq
from rapidfuzz.fuzz import ratio, token_sort_ratio
from shapely import from_wkb, prepare
from shapely.geometry import shape

OSM = 'restaurant bar supermarket pharmacy fitness_centre hotel clothes dining cafes food_shops personal other_shops lodging'.split()
SECTORS = {
    'restaurant': 'restaurant', 'bar': 'bar', 'coffee_shop': 'cafes', 'cafe': 'cafes',
    'casual_eatery': 'dining', 'food_and_beverage_store': 'food_shops',
    'convenience_store': 'food_shops', 'pharmacy_and_drug_store': 'pharmacy',
    'personal_care_and_beauty_store': 'personal', 'personal_or_beauty_service': 'personal',
    'gym': 'fitness_centre', 'fitness_studio': 'fitness_centre',
    'hotel': 'hotel', 'bed_and_breakfast': 'lodging', 'lodging': 'lodging',
    'auto_dealer': 'auto', 'automotive_service': 'auto', 'vehicle_parts_store': 'auto',
    'gas_station': 'fuel', 'fueling_station': 'fuel', 'laundry_service': 'laundry',
    'shopping': 'other_shops', 'superstore': 'other_shops',
}
GENERIC = {'bar','caffe','ristorante','ristoranti','pizzeria','trattoria','osteria','hotel',
           'albergo','farmacia','gelateria','parrucchiere','parrucchieri','srl','snc','sas',
           'di','da','il','la','lo','le','dei','del','della','the','e','and','italia','firenze','prato','pistoia'}
SUPERMARKETS = {'lidl','eurospin','esselunga','conad','conad city','conad superstore','spazio conad','coop fi','carrefour market','carrefour express','penny market','pam panorama'}

def sector(basic, detail, name):
    if detail=='grocery_store' and normalized(name) in SUPERMARKETS: return 'supermarket' 
    if detail in {'pub','irish_pub','beer_garden','gastropub'}: return 'cafes'
    if detail in {'supermarket','hypermarket'}: return 'supermarket'
    if detail in {'fast_food_restaurant','sandwich_shop','gelato_shop','ice_cream_shop'}: return 'dining'
    if detail in {'bakery','delicatessen','pastry_shop','chocolatier','candy_store'}: return 'food_shops'
    if basic == 'fashion_and_apparel_store':
        return 'clothes' if 'clothing' in detail or detail in {'fashion_boutique','fashion_and_apparel_store'} else 'other_shops'
    return SECTORS.get(basic, 'other_shops' if basic.endswith('_store') else None)

def normalized(value):
    value=unicodedata.normalize('NFKD',value.casefold())
    return ' '.join(re.findall(r'[a-z0-9]+',''.join(ch for ch in value if not unicodedata.combining(ch))))

class Locations:
    """Index a neighbourhood by name. Keep distinct civic addresses for adjacent branches."""
    def __init__(self):
        self.bins=defaultdict(list)

    def add(self, name, lat, lon, street='', check=True, category=''):
        norm=normalized(name)
        salient=' '.join(w for w in norm.split() if w not in GENERIC)
        origin=(math.floor(lat/.002),math.floor(lon/.002))
        address=normalized(street)
        if check:
            for dy in (-1,0,1):
                for dx in (-1,0,1):
                    for n,s,a,y,x,other_category in self.bins.get((origin[0]+dy,origin[1]+dx),()):
                        metres=math.hypot((lat-y)*111200,(lon-x)*80000)
                        if metres>135: continue
                        if a and address and a!=address and metres>25: continue
                        if norm==n and metres<=(100 if len(salient)>4 else 24): return False
                        if salient and salient==s and metres<=(130 if len(salient)>6 else 60): return False
                        if category==other_category and metres<=40:
                            short,long=sorted((salient,s),key=len)
                            if len(short)>=5 and len(short)*2>=len(long) and (' '+short+' ') in (' '+long+' '): return False
                        if min(len(salient),len(s))>=6 and metres<=70 and max(ratio(salient,s),token_sort_ratio(salient,s))>=90: return False
        self.bins[origin].append((norm,salient,address,lat,lon,category))
        return True

def candidates(parquet, territory):
    west,south,east,north=territory.bounds
    columns=['id','geometry','names','confidence','basic_category','taxonomy','sources','addresses','operating_status']
    for path in parquet:
        f=pq.ParquetFile(path)
        fields=[f.schema.column(i).path for i in range(len(f.schema))]
        for i in range(f.num_row_groups):
            group=f.metadata.row_group(i)
            x,y=[group.column(fields.index(k)).statistics for k in ('bbox.xmin','bbox.ymin')]
            if x and y and (x.max<west or x.min>east or y.max<south or y.min>north): continue
            for batch in f.iter_batches(row_groups=[i],columns=columns,batch_size=4096):
                for row in batch.to_pylist():
                    confidence=row['confidence'] or 0
                    if row['operating_status']!='open' or confidence<.8: continue
                    name=((row['names'] or {}).get('primary') or '').strip()
                    cat=sector(row['basic_category'] or '',(row['taxonomy'] or {}).get('primary') or '',name)
                    sources=row['sources'] or []
                    if not cat or not name or not sources or any(s['license'] not in {'CDLA-Permissive-2.0','CC0-1.0'} for s in sources): continue
                    point=from_wkb(row['geometry'])
                    if not territory.covers(point): continue
                    addr=next((a for a in row['addresses'] or [] if a.get('country')=='IT'),{})
                    address=', '.join(filter(None,(addr.get('freeform'),addr.get('locality'))))
                    providers={s['dataset'] for s in sources if s['dataset']!='Overture' and s['dataset']}
                    yield confidence,[row['id'],round(point.y,6),round(point.x,6),cat,name,address],providers

def write(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')

def build(paths,data,release):
    coverage=json.loads((data/'coverage.json').read_text())
    territory=shape(coverage['geometry'])
    prepare(territory)
    locations=Locations()
    for key in OSM:
        for _,_,lat,lon,name,*_ in json.loads((data/(key+'.json')).read_text())['rows']:
            if name: locations.add(name,lat,lon,check=False,category=key)
    seen=set()
    rows=[]
    providers=set()
    total=0
    for _,row,src in sorted(candidates(paths,territory),key=lambda e:(-e[0],e[1][0])):
        id_,lat,lon,key,name,address=row
        if id_ in seen: continue
        seen.add(id_)
        total+=1
        if locations.add(name,lat,lon,address,category=key):
            rows.append(row)
            providers.update(src)
    if not rows: raise ValueError('Nessun esercizio importato')
    out=data/'esercizi'
    out.mkdir(exist_ok=True)
    tiles=[]
    def split(part,key):
        xs=[r[2] for r in part]; ys=[r[1] for r in part]
        bounds=[min(xs),min(ys),max(xs),max(ys)]
        if len(part)>1000:
            part.sort(key=lambda r:r[2] if (bounds[2]-bounds[0])*.72>bounds[3]-bounds[1] else r[1])
            middle=len(part)//2
            split(part[:middle],key+'0');split(part[middle:],key+'1')
        else:
            write(out/(key+'.json'),{'release':release,'rows':part})
            tiles.append({'key':key,'bounds':bounds,'count':len(part)})
    split(rows,'zona')
    write(out/'indice.json',{'release':release,'osmTimestamp':coverage['timestamp'],'providers':sorted(providers),'tiles':tiles})
    print(total,'candidati,',len(rows),'aggiunte,',total-len(rows),'corrispondenze escluse', Counter(r[3] for r in rows))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parquet',type=Path,nargs='+')
    parser.add_argument('--release',required=True)
    parser.add_argument('--data',type=Path,default=Path('dati'))
    args=parser.parse_args()
    build(args.parquet,args.data,args.release)

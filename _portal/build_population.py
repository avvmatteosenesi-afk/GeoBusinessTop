"""Generate the local population grid from ISTAT. Run with Python 3 and GDAL."""
import argparse
import csv
import io
import json
import math
import re
import urllib.request
import zipfile
from pathlib import Path
from osgeo import osr

URL = 'https://www.istat.it/wp-content/uploads/2023/07/GrigliaPop2021_Ind_ITA_CSV.zip'
PAGE = 'https://www.istat.it/notizia/statistiche-sulla-popolazione-per-griglia-regolare/'
# This window includes the three provinces and a margin. All national grid cells
# within the window are read, including across the Tuscany regional boundary.
WEST, SOUTH, STEP, NX, NY = 10.35, 43.25, 0.1, 19, 13


def generate(archive, destination):
    source, target = osr.SpatialReference(), osr.SpatialReference()
    source.ImportFromEPSG(4326)
    target.ImportFromEPSG(3035)
    for srs in (source, target):
        srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    transform = osr.CoordinateTransformation(source, target)
    controls = []
    for j in range(NY):
        for i in range(NX):
            x,y,_ = transform.TransformPoint(WEST + i * STEP, SOUTH + j * STEP)
            controls.append([round(x,1),round(y,1)])
    left = math.floor(min(x for x,y in controls)/1000)-6
    bottom = math.floor(min(y for x,y in controls)/1000)-6
    width = math.ceil(max(x for x,y in controls)/1000)+6-left
    height = math.ceil(max(y for x,y in controls)/1000)+6-bottom
    cells = [[None]*width for _ in range(height)]
    age_fields=('Pop_0_15','Pop_15_64','Pop_oltre_65')
    age_groups={field:[[None]*width for _ in range(height)] for field in age_fields}
    with zipfile.ZipFile(archive) as zipped:
        entry, = (n for n in zipped.namelist() if n.lower().endswith(('.txt','.csv')))
        with zipped.open(entry) as raw:
            for row in csv.DictReader(io.TextIOWrapper(raw, encoding='utf-8-sig'), delimiter=';'):
                match = re.fullmatch(r'CRS3035RES1000mN(\d+)E(\d+)', row['GRD_ID'])
                if not match:
                    raise ValueError('Identificativo ISTAT sconosciuto')
                north,east = map(int, match.groups())
                j,i = north//1000-bottom, east//1000-left
                if 0<=i<width and 0<=j<height and row['Pop_Tot'].isdigit():
                    cells[j][i]=int(row['Pop_Tot'])
                    for field in age_fields:
                        if row[field].isdigit():
                            age_groups[field][j][i]=int(row[field])
    if not any(any(v and v>0 for v in row) for row in cells):
        raise ValueError('Popolazione mancante')
    result=dict(year=2021,source=PAGE,west=WEST,south=SOUTH,step=STEP,nx=NX,ny=NY,
                controls=controls,left=left,bottom=bottom,cells=cells,ageGroups=list(age_groups.values()))
    destination.write_text(json.dumps(result,separators=(',',':'))+'\n')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('destination',type=Path)
    p.add_argument('--archive',type=Path)
    args=p.parse_args()
    if args.archive:
        generate(args.archive,args.destination)
    else:
        with urllib.request.urlopen(URL,timeout=120) as response:
            generate(io.BytesIO(response.read()),args.destination)

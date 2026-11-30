import { categories, osmCategories } from './catalogo.js';
const cache=new Map();
export function load(name) {
  if(!cache.has(name)){
    const path=new URL('./dati/'+name+'.json',import.meta.url);
    const request=fetch(path).then(r=>{
      if(!r.ok) throw Error('Archivio territoriale non disponibile');
      return r.json();
    }).catch(error=>{cache.delete(name);throw error;});
    cache.set(name,request);
  }
  return cache.get(name);
}

function ringContains(ring,x,y){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [ax,ay]=ring[i],[bx,by]=ring[j];
    if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
  }
  return inside;
}
export function contains(geometry,[lat,lon]){
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  return polygons.some(([outer,...holes])=>ringContains(outer,lon,lat) && !holes.some(h=>ringContains(h,lon,lat)));
}

const categoryLabels=new Map(Array.from(categories,([filter,label])=>[filter.split('=')[1],label]));
categoryLabels.set('bar','Bar');categoryLabels.set('cafes','Caffè, pub e birrerie');

async function placesNear(center,radius,category,distance,osmTimestamp){
  const index=await load('esercizi/indice');
  if(index.osmTimestamp!==osmTimestamp)throw Error('Cataloghi in aggiornamento');
  const [lat,lon]=center,dy=radius/110000,dx=dy/Math.cos((Math.abs(lat)+dy)*Math.PI/180);
  const needed=index.tiles.filter(({bounds:[w,s,e,n]})=>w<=lon+dx && e>=lon-dx && s<=lat+dy && n>=lat-dy);
  const tiles=await Promise.all(needed.map(tile=>load('esercizi/'+tile.key)));
  const elements=[];
  for(const tile of tiles){
    if(tile.release!==index.release)throw Error('Archivio in aggiornamento');
    for(const [id,y,x,key,name,address] of tile.rows){
      if(category!=='all' && key!==category && !(category==='bar' && key==='cafes'))continue;
      if(Math.abs(y-lat)>dy || Math.abs(x-lon)>dx || distance(center,[y,x])>radius)continue;
      elements.push({type:'overture',id,lat:y,lon:x,tags:{name,address,source:'Overture Maps',categoryLabel:categoryLabels.get(key)}});
    }
  }
  return {elements,release:index.release};
}

export async function archivedActivities(center,radius,category,distance){
  const coverage=await load('coverage');
  if(!contains(coverage.geometry,center)) return null;
  const cityRegister=category==='pubblici_firenze';
  const keys=category==='bar'?['bar','cafes']:category==='all'?osmCategories:osmCategories.includes(category)||cityRegister?[category]:[];
  const archives=await Promise.all(keys.map(load));
  const seen=new Set(),elements=[];
  for(const [index,data] of archives.entries()){
    if((!cityRegister && data.timestamp!==coverage.timestamp) || !Array.isArray(data.rows)) throw Error('Archivio in aggiornamento');
    const categoryLabel=categoryLabels.get(keys[index]),source=cityRegister?'Comune di Firenze':'OpenStreetMap';
    for(const [type,id,lat,lon,name] of data.rows){
      const key=type+'/'+id;
      if(seen.has(key) || Math.abs(lat-center[0])>radius/110000 || distance(center,[lat,lon])>radius)continue;
      seen.add(key);
      elements.push({type,id,lat,lon,tags:{name,source,categoryLabel}});
    }
  }
  if(cityRegister)return {elements,archive:archives[0].timestamp,source:'Comune di Firenze'};
  try{
    const extra=await placesNear(center,radius,category,distance,coverage.timestamp);
    const stamp=extra.release.slice(0,10);
    const label=keys.length?'OSM '+coverage.timestamp.slice(0,10)+' · Overture Maps':'Overture Maps';
    return {elements:elements.concat(extra.elements),archive:stamp,source:label};
  }catch(error){
    if(!keys.length)throw error;
    return {elements,archive:coverage.timestamp,source:'OSM (Overture temporaneamente indisponibile)',partial:true};
  }
}

export function project(grid,[lat,lon]){
  const x=(lon-grid.west)/grid.step,y=(lat-grid.south)/grid.step;
  const i=Math.floor(x),j=Math.floor(y);
  if(i<0 || j<0 || i+1>=grid.nx || j+1>=grid.ny) return null;
  const u=x-i,v=y-j,k=j*grid.nx+i, points=grid.controls;
  return [0,1].map(d=>(1-v)*((1-u)*points[k][d]+u*points[k+1][d])+v*((1-u)*points[k+grid.nx][d]+u*points[k+grid.nx+1][d]));
}

// Integrate the vertical overlap of a disk and a 1 km square in 32 strips.
export function cellShare(dx,dy,r){
  const x0=Math.max(dx,-r),x1=Math.min(dx+1000,r);
  if(x1<=x0 || dy>=r || dy+1000<=-r) return 0;
  if(Math.max(dx*dx,(dx+1000)**2)+Math.max(dy*dy,(dy+1000)**2)<=r*r) return 1;
  const dw=(x1-x0)/32;
  let area=0;
  for(let i=0;i<32;i++){
    const x=x0+(i+.5)*dw,h=Math.sqrt(Math.max(0,r*r-x*x));
    area+=dw*Math.max(0,Math.min(dy+1000,h)-Math.max(dy,-h));
  }
  return area/1e6;
}

export function estimate(grid,center,radius,cells=grid.cells){
  const point=project(grid,center);
  if(!point) return null;
  const [x,y]=point;
  let population=0;
  for(let j=Math.floor((y-radius)/1000);j<=Math.floor((y+radius)/1000);j++){
    for(let i=Math.floor((x-radius)/1000);i<=Math.floor((x+radius)/1000);i++){
      const share=cellShare(i*1000-x,j*1000-y,radius);
      if(!share) continue;
      const value=cells[j-grid.bottom]?.[i-grid.left];
      if(!Number.isFinite(value)) return null;
      population+=value*share;
    }
  }
  return Math.round(population);
}
export async function populationAt(center,radius){
  const [coverage,grid]=await Promise.all([load('coverage'),load('popolazione')]);
  if(!contains(coverage.geometry,center))return null;
  const total=estimate(grid,center,radius);
  return total===null?null:{total,ages:grid.ageGroups.map(cells=>estimate(grid,center,radius,cells))};
}

export async function drawReferenceMap(L,map,towns){
  const coverage=await load('coverage');
  const group=L.layerGroup();
  L.geoJSON(coverage.geometry,{style:{color:'#4f705c',weight:1,fillColor:'#c9dfc3',fillOpacity:.45},interactive:false}).addTo(group);
  for(const town of towns){
    const label=document.createElement('span');label.textContent=town.name;
    L.circleMarker([town.lat,town.lon],{radius:3,color:'#526e5a',interactive:false})
      .bindTooltip(label,{permanent:true,direction:'right',className:'town-label'}).addTo(group);
  }
  group.addTo(map);
  return group;
}

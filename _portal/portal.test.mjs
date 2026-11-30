import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb, digest, token } from './db.mjs';
import { application } from './server.mjs';

test('studi condivisi entro la licenza, scadenza e revoca', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'geo-test-')), db=openDb(join(dir,'test.db'));
  const origin='https://geo.example', server=application(db,origin);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true});});
  const base='http://127.0.0.1:'+server.address().port;
  const get=(url,cookie='')=>fetch(base+url,{headers:{cookie},redirect:'manual'});
  const post=(url,body,cookie='',from=origin)=>fetch(base+url,{method:'POST',headers:{origin:from,cookie},body:new URLSearchParams(body),redirect:'manual'});
  const login=async key=>{
    const r=await post('/clienti/login',{key});
    assert.equal(r.status,303);
    const cookie=r.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Strict; Secure/);
    return cookie.split(';')[0];
  };
  const keys=[token(),token(),token()];
  for(const org of ['a','b']) db.prepare('INSERT INTO organizations VALUES(?,?,?)').run(org,org,'2099-12-31');
  keys.forEach((key,i)=>db.prepare('INSERT INTO members VALUES(?,?,?,?)').run(String(i),i===2?'b':'a','Test',digest(key)));
  assert.match(await (await get('/portale/')).text(),/Accedi all’area clienti/);
  assert.equal((await get('/clienti/mappa')).status,401);
  assert.equal((await post('/clienti/login',{key:'invalid'})).status,401);
  const [a,colleague,b]=await Promise.all(keys.map(login));
  const map=await (await get('/clienti/mappa',a)).text();
  const id=map.match(/name="id" value="([^"]+)"/)[1];
  const study={id,revision:0,name:'Prato <A>',notes:'Localizzazione preliminare',lat:43.89,lon:11.1,city:'43.88,11.096',radius:3000,category:'amenity=bar'};
  assert.equal((await post('/clienti/salva',study,a,'https://other.example')).status,403);
  assert.equal((await post('/clienti/salva',{...study,lon:' '},a)).status,400);
  assert.equal((await post('/clienti/salva',study,a)).status,303);
  assert.equal((await post('/clienti/salva',study,a)).status,409);
  assert.match(await (await get('/clienti/',colleague)).text(),/Prato &lt;A&gt;/);
  assert.doesNotMatch(await (await get('/clienti/',b)).text(),/Prato &lt;A&gt;/);
  assert.equal((await get('/clienti/mappa?id='+id,b)).status,404);
  assert.equal((await post('/clienti/salva',{...study,revision:1},b)).status,409);
  assert.equal((await post('/clienti/salva',{...study,revision:1,notes:'Revisione'},colleague)).status,303);
  assert.equal((await post('/clienti/salva',{...study,revision:1},a)).status,409);
  const reopened=await (await get('/clienti/mappa?id='+id,a)).text();
  assert.match(reopened,/Revisione/);
  assert.match(reopened,/"lat":43.89/);
  db.prepare("UPDATE organizations SET valid_until='2000-01-01' WHERE id='a'").run();
  assert.equal((await get('/clienti/mappa?id='+id,a)).status,401);
  assert.equal((await post('/clienti/login',{key:keys[0]})).status,401);
  db.prepare("UPDATE organizations SET valid_until='2099-12-31' WHERE id='a'").run();
  db.prepare("DELETE FROM members WHERE id='0'").run();
  assert.equal((await get('/clienti/mappa',a)).status,401);
  assert.equal((await post('/clienti/esci',{},colleague)).status,303);
  assert.equal((await post('/clienti/salva',{...study,id:randomUUID()},colleague)).status,401);
  assert.equal((await get('/_portal/db.mjs')).status,404);
});

import { overlap, rentThreshold } from '../retail.js';
import { towns } from '../territori.js';

test('catalogo delle tre province e centri univoci',()=>{
  assert.equal(new Set(towns.map(t=>t.code)).size,68);
  for(const [province,n] of [['PT',20],['PO',7],['FI',41]])
    assert.equal(towns.filter(t=>t.province===province).length,n);
  assert.ok(towns.every(t=>t.lat>43 && t.lat<44.5 && t.lon>10 && t.lon<12));
});
test('sovrapposizioni, zero attività e soglia canone',()=>{
  assert.deepEqual(overlap(new Set(['node/1','way/1']),new Set(['node/1','node/2'])),{onlyA:1,onlyB:1,shared:1});
  assert.deepEqual(overlap(new Set(),new Set()),{onlyA:0,onlyB:0,shared:0});
  assert.deepEqual(rentThreshold(1200,1800,8,25),{delta:600,extra:3});
  assert.deepEqual(rentThreshold(1800,1200,8,25),{delta:-600,extra:3});
  assert.deepEqual(rentThreshold(1.20,1.30,.1,1),{delta:.1,extra:1});
  assert.equal(rentThreshold(0,100,0,25),null);
});

import { readFileSync } from 'node:fs';
import { contains, estimate, cellShare } from '../territorio-dati.js';
test('bacini ISTAT, celle mancanti e archivio cartografico',()=>{
  const readData=name=>JSON.parse(readFileSync(new URL('../dati/'+name+'.json',import.meta.url)));
  const grid=readData('popolazione'), coverage=readData('coverage'), center=[43.88,11.096];
  assert.equal(grid.year,2021);
  assert.equal(grid.ageGroups.length,3);
  for(const town of towns){
    assert.ok(contains(coverage.geometry,[town.lat,town.lon]),town.name);
    assert.ok(Number.isFinite(estimate(grid,[town.lat,town.lon],5000)),town.name);
  }
  assert.equal(contains(coverage.geometry,[45.46,9.19]),false);
  assert.equal(estimate(grid,center,1000,[]),null);
  assert.ok(estimate(grid,center,3000)>estimate(grid,center,1000));
  assert.equal(cellShare(-500,-500,1000),1);
  assert.ok(Math.abs(cellShare(0,0,1000)-Math.PI/4)<0.001);
  for(const key of ['restaurant','bar','pharmacy','supermarket','hotel','clothes','fitness_centre']){
    const data=readData(key);
    assert.equal(data.timestamp,coverage.timestamp);
    assert.ok(data.rows.length>0 && data.rows.every(r=>Number.isFinite(r[2]) && Number.isFinite(r[3])));
  }
});

import { osmCategories } from '../catalogo.js';
test('ogni sede documentata ha fonte, perimetro e collegamenti validi',()=>{
  const read=name=>JSON.parse(readFileSync(new URL('../dati/'+name+'.json',import.meta.url)));
  const {facts,sites}=read('fatturati');
  const keys=new Set(osmCategories.flatMap(cat=>read(cat).rows.map(([type,id])=>type+'/'+id)));
  const linked=new Set();
  for(const site of sites){
    const fact=facts[site.fact];
    assert.ok(towns.some(t=>t.code===site.city));
    assert.ok(['Società','Gruppo','Punto vendita'].includes(fact.scope));
    assert.ok(Number.isFinite(fact.amount) && fact.amount>=0 && fact.period && fact.metric);
    assert.equal(new URL(fact.url).protocol,'https:');
    assert.equal(new URL(site.source).protocol,'https:');
    if(site.osm){
      assert.ok(keys.has(site.osm) && !linked.has(site.osm),site.name);
      linked.add(site.osm);
    }
  }
  const municipal=read('pubblici_firenze').rows;
  assert.equal(new Set(municipal.map(r=>r[1])).size,municipal.length);
  assert.ok(municipal.every(r=>r[0]==='firenze'&&r[2]>43.6&&r[2]<43.9&&r[3]>11&&r[3]<11.4));
});

import { archivedActivities } from '../territorio-dati.js';
import { categories } from '../catalogo.js';
test('i settori geografici restituiscono gli stessi esercizi della scansione completa', async t=>{
  const read=name=>JSON.parse(readFileSync(new URL('../dati/'+name+'.json',import.meta.url)));
  t.mock.method(globalThis,'fetch',async url=>new Response(readFileSync(url)));
  const index=read('esercizi/indice');
  const extras=index.tiles.flatMap(tile=>{
    const data=read('esercizi/'+tile.key);
    assert.equal(data.release,index.release);
    assert.equal(data.rows.length,tile.count);
    return data.rows;
  });
  assert.equal(new Set(extras.map(r=>r[0])).size,extras.length);
  const valid=new Set([...categories.keys()].map(k=>k.split('=')[1]));
  assert.ok(extras.every(r=>r[4] && valid.has(r[3])));
  function distance([lat,x],[y,lon]){
    const rad=Math.PI/180;
    const h=Math.sin((y-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(y*rad)*Math.sin((lon-x)*rad/2)**2;
    return 12742000*Math.asin(Math.sqrt(h));
  }
  for(const center of [[43.88,11.096],[43.933,10.917],[43.903,10.994],[43.77991,11.24498]]){
    for(const [radius,category] of [[3000,'all'],[5000,'restaurant'],[1000,'auto']]){
      const result=await archivedActivities(center,radius,category,distance);
      assert.ok(!result.partial);
      const found=result.elements.filter(e=>e.type==='overture').map(e=>e.id);
      const expected=extras.filter(r=>(category==='all'||category===r[3]) && distance(center,[r[1],r[2]])<=radius);
      assert.deepEqual(new Set(found),new Set(expected.map(r=>r[0])));
      if(category==='all')assert.ok(found.length>0 && result.elements.length>found.length);
    }
  }
});

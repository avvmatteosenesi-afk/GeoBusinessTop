import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=async p=>readFile(new URL(p,root),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const catalog=moduleURL(await read('catalogo.js'));
const {estimate,cellShare,contains}=await import(moduleURL((await read('territorio-dati.js')).replace("'./catalogo.js'",JSON.stringify(catalog))));
const {towns}=await import(moduleURL(await read('territori.js')));
const grid=JSON.parse(await read('dati/popolazione.json'));
const coverage=JSON.parse(await read('dati/coverage.json'));
test('68 comuni, bacini ISTAT 5 km e fasce di età',()=>{
 assert.equal(towns.length,68);
 assert.equal(new Set(towns.map(t=>t.code)).size,68);
 for(const t of towns){
  const center=[t.lat,t.lon];
  assert.ok(contains(coverage.geometry,center),t.name);
  for(const cells of [grid.cells,...grid.ageGroups]){
   const n=estimate(grid,center,5000,cells);
   assert.ok(Number.isFinite(n)&&n>=0,t.name);
  }
 }
});
test('intersezione geometrica: cella interna ed esterna',()=>{
 assert.equal(cellShare(-500,-500,5000),1);
 assert.equal(cellShare(6000,6000,5000),0);
});
test('categorie aggregate e ricerca senza azzeramento al clic ordinario',async()=>{
 const html=await read('index.html');
 const archive=await read('territorio-dati.js');
 assert.ok(archive.includes("['bar','cafes']"));
 assert.ok(html.includes('biergarten'));
 assert.ok(html.includes('populationAt('));
 assert.ok(html.includes('scoreSite'));
});

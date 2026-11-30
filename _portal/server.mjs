import { categories, osmCategories } from '../catalogo.js';
import { towns } from '../territori.js';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { digest, openDb, token } from './db.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const mapHtml = read('../index.html');
const landing = read('../portale/index.html');
const css = read('../portale/portal.css');
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cities=new Map(towns.map(t=>[t.code,t.name]));
const legacyCities=new Map([['43.88,11.096','100005'],['43.903,10.994','047002'],['43.933,10.917','047014']]);
const cityCode=value=>legacyCities.get(value) ?? value;
const assets=new Map(['/catalogo.js','/retail.js','/territori.js','/territorio-dati.js'].map(path=>[path,read('..'+path)]));
const publicFiles=new Map();
for(const name of ['coverage','popolazione','fatturati','pubblici_firenze',...osmCategories]){
  publicFiles.set('/dati/'+name+'.json','application/json; charset=utf-8');
}
const placesIndex=JSON.parse(read('../dati/esercizi/indice.json'));
for(const name of ['indice',...placesIndex.tiles.map(tile=>tile.key)]){
  publicFiles.set('/dati/esercizi/'+name+'.json','application/json; charset=utf-8');
}
publicFiles.set('/dati/esercizi/LICENZA.txt','text/plain; charset=utf-8');
for(const [name,mime] of [['leaflet.js','text/javascript'],['leaflet.css','text/css'],['LICENSE.txt','text/plain'],...['layers','layers-2x','marker-icon','marker-icon-2x','marker-shadow'].map(n=>['images/'+n+'.png','image/png'])]){
  publicFiles.set('/vendor/leaflet/'+name,mime);
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fail = (status,message) => Object.assign(new Error(message),{status});
const layout = (title,body) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · GeoBusiness</title><link rel="stylesheet" href="/portale/portal.css"></head><body><header class="mast"><a class="brand" href="/portale/">GeoBusiness</a><nav><a href="/clienti/">Area clienti</a></nav></header><main>${body}</main></body></html>`;
const login = message => layout('Accesso',`<p class="eyebrow">Area clienti</p><h1>Accedi al portale</h1><section class="card"><form method="post" action="/clienti/login"><label for="key">Codice di accesso personale</label><p>Inserisci il codice ricevuto dal gestore del tuo spazio di lavoro.</p><input id="key" type="password" name="key" autocomplete="current-password" required maxlength="100"> <button>Accedi</button></form>${message ? '<p role="alert">'+escape(message)+'</p>' : ''}</section>`);

async function readForm(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') throw fail(415,'Formato non supportato.');
  let size=0;
  const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>16384) throw fail(413,'Dati troppo lunghi.');
    chunks.push(chunk);
  }
  return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
}

function studyValues(form) {
  const name=form.name?.trim(), notes=form.notes?.trim() ?? '';
  const lat=Number(form.lat), lon=Number(form.lon), radius=Number(form.radius);
  if(!name || name.length>100 || notes.length>1500 || !form.lat?.trim() || !form.lon?.trim() ||
     !Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lon) || Math.abs(lon)>180 ||
     !cities.has(cityCode(form.city)) || !categories.has(form.category) || ![1000,3000,5000].includes(radius)) throw fail(400,'Controlla nome, note e parametri della mappa.');
  return {name,notes,lat,lon,radius,city:cityCode(form.city),category:form.category};
}

function privateMap(row) {
  const study=row ? JSON.parse(row.data) : null;
  const editor=`<section><form id="study-editor" method="post" action="/clienti/salva">
  <h2>${row?'Modifica studio':'Nuovo studio'}</h2>
  <label>Nome dello studio <input name="name" maxlength="100" value="${escape(study?.name ?? '')}" required></label>
  <label>Note <textarea name="notes" maxlength="1500">${escape(study?.notes ?? '')}</textarea></label>
  <input type="hidden" name="id" value="${row?.id ?? randomUUID()}"><input type="hidden" name="revision" value="${row?.revision ?? 0}">
  ${['lat','lon','city','category','radius'].map(k=>'<input type="hidden" name="'+k+'">').join('')}
  <button disabled>Salva studio</button> <a href="/clienti/">Torna all’archivio</a>
  <p>Lo studio conserva il punto, i filtri e le note. Premi Analizza per ottenere i risultati aggiornati.</p></form></section>`;
  const initial=study ? JSON.stringify({lat:study.lat,lon:study.lon,category:study.category,radius:study.radius,city:cityCode(study.city)}) : 'null';
  return mapHtml.replace('<head>','<head><base href="/">').replace('href="./portale/"','href="/portale/"').replace('<!-- study-editor -->',()=>editor+'<script type="application/json" id="study-data">'+initial+'</script>');
}

export function application(db, publicOrigin) {
  const origin=new URL(publicOrigin);
  if (origin.origin !== publicOrigin || (origin.protocol!=='https:' && !(origin.protocol==='http:' && ['127.0.0.1','localhost'].includes(origin.hostname)))) throw Error('Impostare GEOBUSINESS_ORIGIN con l’origine HTTPS del portale.');
  const secure=origin.protocol==='https:';
  const cookieName=secure?'__Host-geobusiness':'geobusiness_dev';
  const cookie=(value,age)=>`${cookieName}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${secure?'; Secure':''}`;
  return createServer(async (req,res)=>{
    const send=(code,body,type='text/html; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type});res.end(body);};
    const go=location=>{res.writeHead(303,{Location:location});res.end();};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    try {
      const url=new URL(req.url,origin), path=url.pathname;
      if(req.method==='GET'){
        if(publicFiles.has(path))return send(200,readFileSync(new URL('..'+path,import.meta.url)),publicFiles.get(path));
        if(assets.has(path)) return send(200,assets.get(path),'text/javascript; charset=utf-8');
        if(path==='/') return send(200,mapHtml);
        if(path==='/portale/portal.css') return send(200,css,'text/css; charset=utf-8');
        if(path==='/portale/' || path==='/portale') return send(200,landing.replace('href="./portal.css"','href="/portale/portal.css"').replace(/<!-- availability -->[\s\S]*?<!-- \/availability -->/,'<a class="button" href="/clienti/">Accedi all’area clienti</a>'));
      }
      if(!path.startsWith('/clienti/')) throw fail(404,'Pagina non trovata.');
      if(req.method==='POST' && req.headers.origin!==publicOrigin) throw fail(403,'Origine della richiesta non valida.');
      const time=Date.now(), today=new Date(time).toISOString().slice(0,10);
      const match=(req.headers.cookie ?? '').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='));
      const hash=match ? digest(match.slice(cookieName.length+1)) : '';
      if(req.method==='POST' && path==='/clienti/login'){
        const {key}=await readForm(req);
        const member=db.prepare('SELECT m.id FROM members m JOIN organizations o ON o.id=m.org WHERE m.key_hash=? AND o.valid_until>=?').get(digest(key?.trim() ?? ''),today);
        if(!member) return send(401,login('Codice non valido o licenza scaduta.'));
        const session=token();
        db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(time,hash);
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),member.id,time+8*3600000);
        res.setHeader('Set-Cookie',cookie(session,8*3600));
        return go('/clienti/');
      }
      if(req.method==='POST' && path==='/clienti/esci'){
        db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
        res.setHeader('Set-Cookie',cookie('',0));
        return go('/clienti/');
      }
      const user=db.prepare(`SELECT o.id AS org,o.name,o.valid_until FROM sessions s JOIN members m ON s.member=m.id
        JOIN organizations o ON o.id=m.org WHERE s.hash=? AND s.expires>? AND o.valid_until>=?`).get(hash,time,today);
      if(!user) return send(req.method==='GET' && path==='/clienti/' ? 200 : 401,login(''));
      if(req.method==='GET' && path==='/clienti/'){
        const rows=db.prepare('SELECT id,data FROM studies WHERE org=? ORDER BY updated DESC,id').all(user.org);
        const items=rows.map(row=>{
          const s=JSON.parse(row.data);
          return `<li><a href="/clienti/mappa?id=${row.id}">${escape(s.name)}</a><small>${cities.get(cityCode(s.city))} · ${categories.get(s.category)} · ${s.radius/1000} km</small></li>`;
        }).join('');
        return send(200,layout('Studi territoriali',`<p class="eyebrow">${escape(user.name)}</p><h1>Studi territoriali</h1><p>Licenza valida fino al ${user.valid_until.split('-').reverse().join('/')} incluso (UTC).</p><a class="button" href="/clienti/mappa">Nuovo studio</a><section class="card"><h2>Archivio</h2>${items?'<ul class="list">'+items+'</ul>':'<p>Il tuo archivio è vuoto. Crea il primo studio scegliendo un punto sulla mappa.</p>'}</section><p></p><form method="post" action="/clienti/esci"><button>Esci dal portale</button></form>`));
      }
      if(req.method==='GET' && path==='/clienti/mappa'){
        const id=url.searchParams.get('id');
        const row=id && db.prepare('SELECT * FROM studies WHERE org=? AND id=?').get(user.org,id);
        if(id && !row) throw fail(404,'Studio non trovato.');
        return send(200,privateMap(row));
      }
      if(req.method==='POST' && path==='/clienti/salva'){
        const form=await readForm(req), values=studyValues(form), revision=Number(form.revision);
        if(!uuid.test(form.id ?? '') || !Number.isSafeInteger(revision) || revision<0) throw fail(400,'Identificativo studio non valido.');
        const data=JSON.stringify(values), updated=new Date(time).toISOString();
        const result= revision===0
          ? db.prepare('INSERT INTO studies(org,id,revision,updated,data) VALUES(?,?,1,?,?) ON CONFLICT(org,id) DO NOTHING').run(user.org,form.id,updated,data)
          : db.prepare('UPDATE studies SET data=?,updated=?,revision=revision+1 WHERE org=? AND id=? AND revision=?').run(data,updated,user.org,form.id,revision);
        if (!result.changes) throw fail(409,'Lo studio è già stato salvato o modificato. Riaprilo dall’archivio prima di aggiornarlo.');
        return go('/clienti/');
      }
      throw fail(404,'Pagina non trovata.');
    } catch(error) {
      if(!error.status) console.error('Errore interno',error.code ?? error.name);
      send(error.status ?? 500,layout('Avviso',`<h1>Avviso</h1><p>${escape(error.status?error.message:'Errore interno.')}</p><a href="/clienti/">Torna all’area clienti</a>`));
    }
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=openDb(process.env.GEOBUSINESS_DB);
  application(db,process.env.GEOBUSINESS_ORIGIN).listen(Number(process.env.PORT ?? 3000),'127.0.0.1');
}


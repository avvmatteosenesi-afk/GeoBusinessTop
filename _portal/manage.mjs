import { randomUUID } from 'node:crypto';
import { openDb, digest, token } from './db.mjs';

const [action, id, value, end] = process.argv.slice(2);
const db = openDb(process.env.GEOBUSINESS_DB);
try {
  if (action === 'license' && /^[a-z0-9-]{1,64}$/.test(id ?? '') && value?.trim() && value.length <= 120 &&
      /^\d{4}-\d{2}-\d{2}$/.test(end ?? '') && new Date(end).toISOString().slice(0,10) === end) {
    db.prepare(`INSERT INTO organizations VALUES(?,?,?) ON CONFLICT(id)
      DO UPDATE SET name=excluded.name,valid_until=excluded.valid_until`).run(id, value.trim(), end);
    console.log('Licenza aggiornata.');
  } else if (action === 'issue' && id && value?.trim() && value.length <= 120) {
    const member = randomUUID(), key = token();
    db.prepare('INSERT INTO members VALUES(?,?,?,?)').run(member,id,value.trim(),digest(key));
    console.log('ID utente:',member);
    console.log('Codice personale (mostrato una volta):',key);
  } else if (action === 'revoke' && id) {
    const {changes} = db.prepare('DELETE FROM members WHERE id=?').run(id);
    if (!changes) throw Error('Utente sconosciuto.');
    console.log('Accesso revocato.');
  } else throw Error('Uso: license ID NOME AAAA-MM-GG | issue ID_ORGANIZZAZIONE NOME_UTENTE | revoke ID_UTENTE');
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
} finally { db.close(); }

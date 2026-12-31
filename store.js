// Stockage local (IndexedDB). Ne reçoit que du contenu déjà chiffré,
// à l'exception des surnoms, des dates de création et des identifiants techniques.
export const TABLES = ['profiles', 'spaces', 'grants', 'notes', 'items'];
// La démo a sa propre base : aucun mélange possible avec les vrais profils.
export const DEMO = globalThis.location?.hash === '#demo';
let dbp;
const db = () => dbp ??= new Promise((ok, ko) => {
  const r = indexedDB.open(DEMO ? 'foyer-demo' : 'foyer', 2);
  r.onupgradeneeded = () => TABLES.filter(t => !r.result.objectStoreNames.contains(t))
    .forEach(t => r.result.createObjectStore(t, { keyPath: 'id' }));
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; ok(r.result); };
  r.onblocked = () => ko(new Error('Ferme les autres onglets Foyer, puis recharge la page.'));
  r.onerror = () => ko(r.error);
});
export async function readAll() {
  const d = await db();
  return new Promise((ok, ko) => {
    const tx = d.transaction(TABLES), out = {};
    for (const t of TABLES) tx.objectStore(t).getAll().onsuccess = e => { out[t] = e.target.result; };
    tx.oncomplete = () => ok(out);
    tx.onerror = tx.onabort = () => ko(tx.error);
  });
}
// Tout ou rien : une écriture interrompue ne laisse pas de données à moitié enregistrées.
export async function write({ put = {}, del = {}, ifEmpty = false, clear = false }) {
  const d = await db();
  return new Promise((ok, ko) => {
    const tx = d.transaction(TABLES, 'readwrite', { durability: 'strict' });
    let refused = false;
    const go = () => {
      if (clear) TABLES.forEach(t => tx.objectStore(t).clear());
      for (const [t, rows] of Object.entries(put)) rows.forEach(r => tx.objectStore(t).put(r));
      for (const [t, ids] of Object.entries(del)) ids.forEach(i => tx.objectStore(t).delete(i));
    };
    if (ifEmpty) tx.objectStore('profiles').count().onsuccess = e => {
      if (e.target.result) { refused = true; tx.abort(); } else go();
    }; else go();
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => ko(refused ? new Error('Cet appareil contient déjà des profils.') : tx.error);
  });
}

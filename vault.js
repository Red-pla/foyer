// Règles du coffre : profils, espaces, droits, sauvegarde.
// Un droit de lecture = posséder la clé de l'espace. Il n'existe pas de clé « administrateur ».
import * as C from './crypto.js';
import * as S from './store.js';

const ctxGrant = (space, member) => `acces|${space}|${member}`;
const ctxNote = n => `note|${n.spaceId}|${n.id}`;
const ctxItem = n => `element|${n.spaceId}|${n.id}`;
const now = () => new Date().toISOString();

async function wrapMaster(mk, id, phrase, code) {
  const salt = C.random(16), saltRec = C.random(16);
  return {
    kdf: { ...C.KDF }, salt: C.b64(salt), saltRec: C.b64(saltRec),
    byPhrase: await C.seal(await C.phraseKey(phrase, salt, C.KDF), mk, `maitre-phrase|${id}`),
    byCode: await C.seal(await C.codeKey(code, saltRec), mk, `maitre-secours|${id}`) };
}
async function makeSpace(type, member) {
  const space = { id: C.newId(), type }, key = C.random(32);
  const grant = await grantFor(space.id, member, key);
  key.fill(0);
  return { space, grant };
}
const grantFor = async (spaceId, member, key) => ({
  id: `${spaceId}|${member.id}`, spaceId, memberId: member.id,
  ...await C.sealFor(member.pub, key, ctxGrant(spaceId, member.id)) });

// Premier profil : fonde la famille. Les suivants n'ont que leur espace privé
// jusqu'à ce qu'un parent leur ouvre les espaces partagés.
export async function createProfile(nick, phrase, code, founder, look) {
  const id = C.newId(), mk = C.random(32), pair = await C.newPair();
  const profile = { id, nick, look, createdAt: now(), pub: pair.pub,
    priv: await C.seal(await C.aesKey(mk), pair.priv, `cle-privee|${id}`),
    ...await wrapMaster(mk, id, phrase, code) };
  mk.fill(0); pair.priv.fill(0);
  const made = await Promise.all((founder ? ['prive', 'famille', 'budget'] : ['prive']).map(t => makeSpace(t, profile)));
  await S.write({ ifEmpty: founder,
    put: { profiles: [profile], spaces: made.map(x => x.space), grants: made.map(x => x.grant) } });
  return id;
}

const masterByPhrase = async (p, phrase) =>
  C.open(await C.phraseKey(phrase, C.unb64(p.salt), p.kdf), p.byPhrase, `maitre-phrase|${p.id}`);
const masterByCode = async (p, code) =>
  C.open(await C.codeKey(code, C.unb64(p.saltRec)), p.byCode, `maitre-secours|${p.id}`);
const getProfile = async id => (await S.readAll()).profiles.find(p => p.id === id);

export async function unlock(id, phrase) {
  const p = await getProfile(id);
  const mk = await masterByPhrase(p, phrase);
  const rawPriv = await C.open(await C.aesKey(mk), p.priv, `cle-privee|${id}`);
  mk.fill(0);
  const session = { id, nick: p.nick, look: (await members()).find(m => m.id === id).look, pub: p.pub, priv: await C.importPriv(rawPriv), spaces: {}, rights: {} };
  rawPriv.fill(0);
  await loadSpaces(session);
  return session;
}
async function loadSpaces(session) {
  const { spaces, grants } = await S.readAll();
  for (const g of grants.filter(g => g.memberId === session.id)) {
    const raw = await openGrant(session, g);
    session.spaces[spaces.find(s => s.id === g.spaceId).type] = { id: g.spaceId, key: await C.aesKey(raw) };
    raw.fill(0);
  }
}
const openGrant = (s, g) => C.openFrom(s.priv, s.pub, g, ctxGrant(g.spaceId, s.id));

// Code de secours : vérifié d'abord, puis phrase ET code sont remplacés.
export async function checkCode(id, code) {
  (await masterByCode(await getProfile(id), code)).fill(0);
}
export async function recover(id, oldCode, phrase, code) {
  const p = await getProfile(id), mk = await masterByCode(p, oldCode);
  const wraps = await wrapMaster(mk, id, phrase, code);
  mk.fill(0);
  await S.write({ put: { profiles: [{ ...p, ...wraps }] } });
}

// ---------- Membres
// Avatar et couleur ne sont pas chiffrés : l'écran d'accueil les montre avant toute phrase secrète.
const slot = (v, i) => Number.isInteger(v) && v >= 0 && v < 8 ? v : i % 8;
export async function setLook(session, look) {
  await S.write({ put: { profiles: [{ ...await getProfile(session.id), look }] } });
  session.look = look;
}
export async function members() {
  const { profiles, spaces, grants } = await S.readAll();
  const typeOf = Object.fromEntries(spaces.map(s => [s.id, s.type]));
  return profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((p, i) => {
    const t = grants.filter(g => g.memberId === p.id).map(g => typeOf[g.spaceId]);
    return { id: p.id, nick: p.nick, look: { a: slot(p.look?.a, i), c: slot(p.look?.c, i) }, role: t.includes('budget') ? 'parent' : t.includes('famille') ? 'enfant' : 'attente' };
  });
}
export async function approve(session, memberId, role) {
  const { profiles, grants } = await S.readAll();
  const member = profiles.find(p => p.id === memberId), out = [];
  for (const type of role === 'parent' ? ['famille', 'budget'] : ['famille']) {
    const spaceId = session.spaces[type].id;
    const raw = await openGrant(session, grants.find(g => g.spaceId === spaceId && g.memberId === session.id));
    out.push(await grantFor(spaceId, member, raw));
    raw.fill(0);
  }
  await S.write({ put: { grants: out } });
}

// ---------- Notes de test
export async function listNotes(session, type) {
  const space = session.spaces[type];
  const rows = (await S.readAll()).notes.filter(n => n.spaceId === space.id);
  const out = await Promise.all(rows.map(async n => {
    try { return { id: n.id, ...await C.openJson(space.key, n, ctxNote(n)) }; }
    catch { return { id: n.id, damaged: true, at: '' }; }
  }));
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export async function addNote(session, type, text) {
  const space = session.spaces[type], n = { id: C.newId(), spaceId: space.id };
  Object.assign(n, await C.sealJson(space.key, { text, by: session.nick, at: now() }, ctxNote(n)));
  await S.write({ put: { notes: [n] } });
}
export const removeNote = id => S.write({ del: { notes: [id] } });

// ---------- Planning : événements, catégories, congés, créneaux « Occupé »
// Même le type d'élément est chiffré : le stockage ne montre que des blocs.
const typeOf = (session, spaceId) => Object.keys(session.spaces).find(t => session.spaces[t].id === spaceId);
export async function listItems(session) {
  const items = [];
  let damaged = 0;
  await Promise.all((await S.readAll()).items.map(async r => {
    const space = typeOf(session, r.spaceId);
    if (!space) return;
    try { items.push({ ...await C.openJson(session.spaces[space].key, r, ctxItem(r)), id: r.id, space }); } catch { damaged++; }
  }));
  // Droits de la personne, relus à chaque lecture. Les parents les ont tous.
  const mine = items.find(i => i.k === 'rights' && i.space === 'famille' && i.who === session.id)?.r || {};
  session.rights = Object.fromEntries(Object.keys(RIGHTS).map(k => [k, !!session.spaces.budget || (mine[k] ?? RIGHTS[k])]));
  return { items, damaged };
}
// Droits de départ d'un enfant, réglables par les parents
export const RIGHTS = { add: true, check: true, del: false, list: false, propose: true, menus: false, info: true, edit: false };
const CHECK = ['done', 'doneAt', 'doneBy', 'due', 'prevDue', 'lastDone'];
// Un enfant peut-il créer (sans old), modifier, ou supprimer (sans data) cet élément de la famille ?
function permit(session, old, data) {
  const r = session.rights, me = session.id, own = old?.by === me;
  if (old && data && (data.k !== old.k || data.by !== old.by)) return false;
  if (!old && 'by' in data && data.by !== me) return false;
  switch ((old || data).k) {
    case 'event': return !old || own;
    case 'busy': return (old || data).who === me && (!data || data.who === me);
    case 'cat': return !old && !data.cid;
    case 'known': return !!data && r.add;
    case 'li':
      if (!old) return r.add;
      if (own || r.del) return true;
      return !!data && r.check && [...new Set([...Object.keys(old), ...Object.keys(data)])].every(k => k === 'id' || k === 'space' || CHECK.includes(k) || JSON.stringify(old[k]) === JSON.stringify(data[k]));
    case 'list': return old ? own : r.list;
    case 'meal': {
      if (r.menus) return true;
      if (old && !(own && old.status === 'prop')) return false;
      return !data || (data.status === 'prop' && (!!old || r.propose));
    }
    case 'dish': case 'mrep': return r.menus;
    case 'bday': case 'tel': return old ? own || r.edit : r.info;
  }
  return false; // congés, rayons, droits : parents seulement
}
// Tant qu'il n'y a pas de serveur, ces règles sont appliquées par l'app, pas par le chiffrement.
export const mayEdit = (session, item) => item.space === 'prive' || !!session.spaces.budget || permit(session, item, null);
export async function saveItems(session, { puts = [], dels = [] }) {
  const { items } = await listItems(session), old = Object.fromEntries(items.map(i => [i.id, i])), rows = [];
  const free = space => space !== 'famille' || !!session.spaces.budget;
  for (const id of dels) if (old[id] && !free(old[id].space) && !permit(session, old[id], null)) throw new Error('Tu n’as pas le droit de supprimer cet élément.');
  for (const { id = C.newId(), space, data } of puts) {
    if (old[id] && old[id].space !== space) throw new Error('Opération impossible.');
    if (!free(space) && !permit(session, old[id], data)) throw new Error('Tu n’as pas le droit de faire cette modification.');
    const row = { id, spaceId: session.spaces[space].id };
    rows.push(Object.assign(row, await C.sealJson(session.spaces[space].key, data, ctxItem(row))));
  }
  await S.write({ put: { items: rows }, del: { items: dels } });
}
export const newId = C.newId;

// ---------- Contrôle : essaie réellement d'ouvrir chaque espace avec les clés de la session
export async function audit(session) {
  const { profiles, spaces, grants, notes, items } = await S.readAll(), out = [];
  for (const s of spaces) {
    let opened = false;
    const own = grants.filter(g => g.spaceId === s.id);
    for (const g of own) try { (await openGrant(session, g)).fill(0); opened = true; } catch { /* refusé */ }
    for (const n of notes.filter(n => n.spaceId === s.id)) for (const k of Object.values(session.spaces))
      try { await C.openJson(k.key, n, ctxNote(n)); opened = true; } catch { /* refusé */ }
    for (const n of items.filter(n => n.spaceId === s.id)) for (const k of Object.values(session.spaces))
      try { await C.openJson(k.key, n, ctxItem(n)); opened = true; } catch { /* refusé */ }
    out.push({ type: s.type, opened, owner: s.type === 'prive' ? profiles.find(p => p.id === own[0]?.memberId)?.nick : null });
  }
  return out;
}
export const rawStorage = async () => JSON.stringify(await S.readAll(), null, 1);

// ---------- Sauvegarde
export async function backup() {
  const data = await S.readAll();
  return JSON.stringify({ format: 'foyer-sauvegarde', version: 2, createdAt: now(),
    sha256: await C.sha256(JSON.stringify(data)), data });
}
const str = (v, max = 4e6) => typeof v === 'string' && v.length > 0 && v.length <= max;
const box = b => b && str(b.iv, 64) && str(b.ct);
const valid = {
  profiles: p => str(p.nick, 24) && str(p.createdAt, 40) && str(p.pub, 200) && str(p.salt, 64) && str(p.saltRec, 64)
    && box(p.priv) && box(p.byPhrase) && box(p.byCode)
    && p.kdf?.m >= 65536 && p.kdf.m <= 262144 && p.kdf.t >= 3 && p.kdf.t <= 10 && p.kdf.p === 1,
  spaces: s => ['famille', 'budget', 'prive'].includes(s.type),
  grants: g => str(g.spaceId, 64) && str(g.memberId, 64) && str(g.epk, 200) && box(g),
  notes: n => str(n.spaceId, 64) && box(n),
  items: n => str(n.spaceId, 64) && box(n) };
export async function restore(text) {
  let f;
  try { f = JSON.parse(text); } catch { throw new Error("Ce fichier n'est pas une sauvegarde Foyer."); }
  if (f?.format !== 'foyer-sauvegarde' || !Number.isInteger(f.version) || f.version < 1) throw new Error("Ce fichier n'est pas une sauvegarde Foyer.");
  if (f.version > 2) throw new Error('Cette sauvegarde vient d’une version plus récente de Foyer.');
  const intact = f.data && await C.sha256(JSON.stringify(f.data)) === f.sha256;
  if (intact && f.version === 1) f.data.items = []; // sauvegarde de la version 0.2.0
  const ok = intact
    && S.TABLES.every(t => Array.isArray(f.data[t]) && f.data[t].every(r => r && str(r.id, 80) && valid[t](r)))
    && f.data.profiles.length > 0
    && f.data.grants.every(g => f.data.spaces.some(s => s.id === g.spaceId) && f.data.profiles.some(p => p.id === g.memberId));
  if (!ok) throw new Error('Sauvegarde abîmée ou modifiée : rien n’a été restauré.');
  await S.write({ ifEmpty: true, put: Object.fromEntries(S.TABLES.map(t => [t, f.data[t]])) });
}
export const wipe = () => S.write({ clear: true });

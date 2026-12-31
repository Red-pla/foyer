// Primitives de chiffrement. Aucun accès à l'écran ni au stockage ici.
import { WORDS } from './words.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = globalThis.crypto?.subtle;
export const KDF = { m: 65536, t: 3, p: 1 }; // Argon2id : 64 Mio, 3 passes

export const random = n => crypto.getRandomValues(new Uint8Array(n));
export const newId = () => [...random(16)].map(b => b.toString(16).padStart(2, '0')).join('');
export const b64 = buf => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// ---------- AES-256-GCM. « context » lie chaque contenu à son emplacement :
// un bloc déplacé ou recopié ailleurs est refusé.
export const aesKey = raw => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(key, bytes, context) {
  const iv = random(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, key, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}
export async function open(key, box, context) {
  return new Uint8Array(await subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(context) }, key, unb64(box.ct)));
}
// Le contenu est complété à un multiple de 256 octets pour masquer sa longueur exacte.
export function sealJson(key, value, context) {
  const raw = enc.encode(JSON.stringify(value));
  const padded = new Uint8Array(Math.ceil((raw.length + 1) / 256) * 256).fill(32);
  padded.set(raw);
  return seal(key, padded, context);
}
export const openJson = async (key, box, context) => JSON.parse(dec.decode(await open(key, box, context)));

// ---------- Phrase secrète : 5 mots parmi 2048 = 55 bits, ralentis par Argon2id
export const newPhrase = () => [...crypto.getRandomValues(new Uint16Array(5))].map(n => WORDS[n % 2048]).join(' ');
export const cleanPhrase = s => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z]+/).filter(Boolean).join(' ');
export async function phraseKey(phrase, salt, { m, t, p }) {
  const raw = await globalThis.hashwasm.argon2id({
    password: cleanPhrase(phrase), salt, memorySize: m, iterations: t, parallelism: p,
    hashLength: 32, outputType: 'binary' });
  const key = await aesKey(raw);
  raw.fill(0);
  return key;
}

// ---------- Code de secours : 28 caractères, 140 bits aléatoires
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...random(28)].map(b => ALPHA[b & 31]).join('').match(/.{4}/g).join('-');
export const cleanCode = s => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
export async function codeKey(code, salt) {
  const ikm = await subtle.importKey('raw', enc.encode(cleanCode(code)), 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('foyer/secours/v1') },
    ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// ---------- Partage d'une clé d'espace à une personne (ECDH P-256 éphémère)
const EC = { name: 'ECDH', namedCurve: 'P-256' };
export async function newPair() {
  const pair = await subtle.generateKey(EC, true, ['deriveKey']);
  return {
    pub: b64(await subtle.exportKey('raw', pair.publicKey)),
    priv: new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey)) };
}
export const importPriv = raw => subtle.importKey('pkcs8', raw, EC, false, ['deriveBits']);
async function sharedKey(priv, pubB64, context) {
  const pub = await subtle.importKey('raw', unb64(pubB64), EC, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const ikm = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(context) },
    ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealFor(pub, bytes, context) {
  const eph = await subtle.generateKey(EC, false, ['deriveBits']);
  const epk = b64(await subtle.exportKey('raw', eph.publicKey));
  const key = await sharedKey(eph.privateKey, pub, `${context}|${epk}|${pub}`);
  return { epk, ...await seal(key, bytes, context) };
}
export async function openFrom(priv, pub, box, context) {
  return open(await sharedKey(priv, box.epk, `${context}|${box.epk}|${pub}`), box, context);
}
export const sha256 = async text => b64(await subtle.digest('SHA-256', enc.encode(text)));

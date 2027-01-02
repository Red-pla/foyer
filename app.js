// Écrans. Tout texte passe par des nœuds texte : jamais d'innerHTML.
import * as V from './vault.js';
import { h, show, toast, btn, back, page, form, fail, secretInput } from './ui.js';
import { calendar, categories, holidays, tick } from './calendar.js';
import { budget } from './money.js';
import { home as accueil } from './home.js';
import { disc, paint, lookPicker } from './look.js';
import { lists } from './lists.js';
import { birthdays, phones, favorites, rights, myRights } from './info.js';
import { DEMO } from './store.js';
import { buildDemo, complete, demoPhrase, switchMode } from './demo.js';
import { newPhrase, newCode, cleanPhrase, cleanCode } from './crypto.js';

export const VERSION = '0.6.0'; // la même que dans sw.js
const IDLE = 120_000, IDLE_SETUP = 600_000, WARN = 20_000;
const root = document.getElementById('app'), cover = document.getElementById('cover');
let session = null, limit = 0, last = Date.now();

const NAMES = { famille: 'Famille', budget: 'Budget commun', prive: 'Mon espace privé' };
const ROLES = { parent: 'Parent', enfant: 'Enfant', attente: 'En attente' };
function phraseField(id = 'phrase', label = 'Phrase secrète (5 mots)') {
  const input = secretInput(id, { class: 'masked', autofocus: true });
  const t = btn('Afficher', () => { t.textContent = input.classList.toggle('masked') ? 'Afficher' : 'Masquer'; }, 'link');
  return { input, el: h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { for: id }, label), t), input) };
}

// ---------- Verrouillage
function lock() {
  session = null; limit = 0;
  root.replaceChildren(); cover.classList.add('on');
  location.reload(); // la page repart de zéro : les clés ne restent pas en mémoire
}
const touch = () => { if (!expired()) last = Date.now(); };
const expired = () => limit && Date.now() - last >= limit;
for (const ev of ['pointerdown', 'keydown', 'input']) addEventListener(ev, touch, { capture: true, passive: true });
addEventListener('scroll', touch, { capture: true, passive: true });
setInterval(() => {
  if (!limit) return;
  if (expired()) return lock();
  const left = limit - (Date.now() - last);
  if (left <= WARN) toast(`Verrouillage dans ${Math.ceil(left / 1000)} s`);
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cover.classList.toggle('on', !!limit);
  else if (expired()) lock(); else cover.classList.remove('on');
});
addEventListener('pagehide', () => { if (limit) { session = null; root.replaceChildren(); } });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

// ---------- Accueil
let stale = false; // une nouvelle version est prête
const onHome = () => !!root.querySelector('.person, .logo');
const about = () => h('p', { class: 'hint' }, `Foyer ${VERSION}. Version de test : données fictives uniquement.`);
async function home() {
  if (stale) return location.reload();
  limit = 0;
  const people = await V.members();
  if (DEMO) return demoHome(people);
  if (!people.length) return show(page(
    h('img', { src: 'icons/icon-192.png', alt: '', class: 'logo' }),
    h('h1', null, 'Foyer'),
    h('p', { class: 'lead' }, 'Le planning et le budget de la famille, chiffrés sur cet appareil.'),
    h('p', { class: 'notice' }, 'Version de test : utilise uniquement des données fictives.'),
    btn('Créer le premier profil parent', () => setup(true), 'primary'),
    btn('Restaurer une sauvegarde', restoreScreen),
    btn('Essayer la démo, sans phrase secrète', () => switchMode(true)), about()));
  show(page(
    h('h1', null, 'Qui es-tu ?'),
    faces(people, unlockScreen),
    btn('Créer mon profil', () => setup(false)),
    btn('Mode démo, sans phrase secrète', () => switchMode(true)),
    about()));
}
const faces = (people, open) => h('div', { class: 'people' }, people.map(p => paint(h('button', { type: 'button', class: 'person', onclick: e => { e.currentTarget.classList.add('busy'); open(p); } },
  disc(p.look, 76), h('strong', null, p.nick), p.role === 'attente' ? h('small', null, 'En attente d’un parent') : DEMO && h('small', null, ROLES[p.role])), [p.look])));
async function demoHome(people) {
  if (!complete(people)) {
    show(page(h('h1', null, 'Préparation de la démo…'), h('p', null, 'Quelques secondes, la première fois seulement.')));
    await buildDemo(); people = await V.members();
  }
  let busy = false;
  show(page(h('h1', null, 'Mode démo'), h('p', { class: 'notice' }, 'Famille fictive, sans phrase secrète ni verrouillage automatique. N’y mets jamais de vraies données.'),
    faces(people, async p => {
      if (busy) return; busy = true;
      session = await V.unlock(p.id, demoPhrase(p.id)); accueil(ctx);
    }),
    btn('Quitter la démo', () => switchMode(false)), about()));
}
function unlockScreen(p) {
  const f = phraseField();
  show(page(back(home), h('h1', null, `Bonjour ${p.nick}`),
    form([f.el, h('p', { class: 'hint' }, 'Appareil partagé : n’enregistre pas cette phrase dans le navigateur.')], 'Ouvrir', async () => {
      if (cleanPhrase(f.input.value).split(' ').length !== 5) fail('La phrase secrète compte 5 mots.');
      try { session = await V.unlock(p.id, f.input.value); } catch { fail('Phrase secrète incorrecte, ou profil abîmé.'); }
      f.input.value = ''; limit = IDLE; last = Date.now(); accueil(ctx);
    }),
    btn('J’ai oublié ma phrase secrète', () => recoverScreen(p), 'link')));
}

// ---------- Création de profil et renouvellement des secrets
async function setup(founder) {
  const n = (await V.members()).length % 8, look = lookPicker({ a: n, c: n });
  limit = IDLE_SETUP; last = Date.now();
  const nick = h('input', { id: 'nick', maxlength: 24, autocomplete: 'off', autofocus: true });
  show(page(back(home), h('h1', null, founder ? 'Premier profil parent' : 'Créer mon profil'),
    h('p', null, founder ? 'Tu pourras ensuite ouvrir les espaces partagés aux autres.'
      : 'Ton espace privé sera prêt tout de suite. Un parent t’ouvrira ensuite l’espace famille.'),
    form([h('div', { class: 'field' }, h('label', { for: 'nick' }, 'Prénom ou surnom'), nick,
      h('p', { class: 'hint' }, 'Visible sur l’écran d’accueil, comme l’avatar et la couleur. Un surnom suffit.')), look.el], 'Continuer', async () => {
      const name = nick.value.trim() || fail('Indique un prénom ou un surnom.');
      if ((await V.members()).some(m => m.nick.toLowerCase() === name.toLowerCase())) fail('Ce nom est déjà pris.');
      secrets(name, (phrase, code) => V.createProfile(name, phrase, code, founder, look.value()));
    })));
}
function secrets(nick, save) {
  let phrase = newPhrase();
  const code = newCode();
  const words = h('ol', { class: 'words', id: 'words' });
  const draw = () => words.replaceChildren(...phrase.split(' ').map(w => h('li', null, w)));
  draw();
  const cancel = back(home);
  const step1 = () => show(page(cancel, h('p', { class: 'step' }, 'Étape 1 sur 3'), h('h1', null, 'Ta phrase secrète'),
    h('p', null, 'Retiens ces 5 mots, dans l’ordre. Les accents et les majuscules ne comptent pas. Personne d’autre ne doit les voir.'), words,
    btn('Tirer 5 autres mots', () => { phrase = newPhrase(); draw(); }), btn('Je l’ai retenue', step2, 'primary')));
  const step2 = () => {
    const f = phraseField('confirm', 'Retape ta phrase secrète');
    show(page(btn('← Revoir les mots', step1, 'link'), h('p', { class: 'step' }, 'Étape 2 sur 3'), h('h1', null, 'Vérifions'),
      form([f.el], 'Vérifier', () => cleanPhrase(f.input.value) === cleanPhrase(phrase) ? step3() : fail('Ce ne sont pas les bons mots. Tu peux les revoir.'))));
  };
  const step3 = () => {
    const end = secretInput('last4', { maxlength: 6, class: 'short' });
    show(page(cancel, h('p', { class: 'step' }, 'Étape 3 sur 3'), h('h1', null, 'Ton code de secours'),
      h('p', null, 'Il sert si tu oublies ta phrase secrète. Garde-le sur papier, dans un endroit sûr.'),
      h('div', { class: 'printable' }, h('p', { class: 'print-only' }, `Foyer – code de secours de ${nick}`), h('p', { class: 'code', id: 'code' }, code),
        h('p', { class: 'print-only' }, 'Ce code ouvre l’espace privé de cette personne. À conserver en lieu sûr.')),
      btn('Imprimer le code', () => print()),
      h('p', { class: 'notice' }, 'Sans la phrase ni ce code, ton espace privé est définitivement perdu. Personne ne pourra le rouvrir.'),
      form([h('div', { class: 'field' }, h('label', { for: 'last4' }, 'Recopie les 4 derniers caractères du code'), end)], 'Terminer', async () => {
        if (cleanCode(end.value) !== code.slice(-4)) fail('Ce ne sont pas les 4 derniers caractères.');
        await save(phrase, code);
        navigator.storage?.persist?.();
        await home(); toast('C’est prêt. Ouvre ton profil avec ta phrase secrète.');
      })));
  };
  step1();
}
function recoverScreen(p) {
  const input = secretInput('recovery', { autofocus: true, placeholder: 'XXXX-XXXX-…' });
  show(page(back(() => unlockScreen(p)), h('h1', null, 'Code de secours'),
    h('p', null, `Entre le code imprimé de ${p.nick}. Tu recevras ensuite une nouvelle phrase et un nouveau code : l’ancien ne marchera plus sur cet appareil.`),
    form([h('div', { class: 'field' }, h('label', { for: 'recovery' }, 'Code de secours (28 caractères)'), input)], 'Vérifier le code', async () => {
      const old = input.value;
      try { await V.checkCode(p.id, old); } catch { fail('Code de secours incorrect.'); }
      limit = IDLE_SETUP; last = Date.now();
      secrets(p.nick, (phrase, code) => V.recover(p.id, old, phrase, code));
    })));
}
function restoreScreen() {
  const file = h('input', { id: 'file', type: 'file', accept: '.json,application/json' });
  show(page(back(home), h('h1', null, 'Restaurer une sauvegarde'),
    h('p', null, 'Chacun rouvrira son profil avec la phrase secrète valable au moment de la sauvegarde.'),
    form([h('div', { class: 'field' }, h('label', { for: 'file' }, 'Fichier de sauvegarde'), file)], 'Restaurer', async () => {
      const f = file.files[0] || fail('Choisis un fichier.');
      if (f.size > 50e6) fail('Ce fichier est trop gros.');
      await V.restore(await f.text());
      await home(); toast('Sauvegarde restaurée.');
    })));
}

// ---------- Session ouverte
const icon = d => { const el = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`, 'image/svg+xml').documentElement; return document.importNode(el, true); };
function shell(active, ...kids) {
  const main = h('main', null, ...kids), first = main.firstElementChild, isBack = first?.textContent.startsWith('←');
  const tab = (id, label, fn) => h('button', { type: 'button', class: `tab ${id}`, 'aria-current': active === id ? 'page' : null, onclick: fn }, label);
  const me = h('button', { type: 'button', id: 'me', 'aria-label': `${session.nick} : profil et réglages`, onclick: profile }, disc(session.look, 40));
  show(DEMO && h('p', { class: 'demo' }, 'Démo : données fictives, sans protection'),
    h('header', null, isBack ? first : main.querySelector('h1'), h('span', { class: 'actions' }, me, h('button', { type: 'button', class: 'lock', 'aria-label': 'Changer de personne', title: 'Changer de personne', onclick: lock }, icon('M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z')))),
    main, h('nav', { 'aria-label': 'Navigation' }, tab('accueil', 'Accueil', () => accueil(ctx)), tab('famille', 'Planning', () => space('famille')), tab('listes', 'Listes', () => lists(ctx)),
      session.spaces.budget && tab('budget', 'Budget', () => space('budget')), tab('prive', 'Privé', () => space('prive'))));
}
function profile() {
  shell('profil', h('h1', null, session.nick), h('div', { class: 'stack' }, h('div', { class: 'portrait' }, disc(session.look, 110)),
    btn('Numéros utiles', () => needFamily(phones)), btn('Anniversaires', () => needFamily(birthdays)), btn('Mes favoris', () => favorites(ctx, profile)), btn('Avatar et couleur', changeLook),
    session.spaces.famille && !session.spaces.budget && btn('Mes droits', () => myRights(ctx, profile)), session.spaces.budget && btn('Gestion', manage), btn('Contrôle de sécurité', check), btn('Verrouiller l’app', lock, 'primary')), about());
}
const needFamily = fn => session.spaces.famille ? fn(ctx, profile) : toast('Un parent doit d’abord t’ouvrir l’espace famille.');
function changeLook() {
  const look = lookPicker(session.look);
  shell('profil', back(profile), h('h1', null, 'Avatar et couleur'), h('p', { class: 'hint' }, 'Visibles sur l’écran d’accueil, sans phrase secrète.'),
    form(look.el, 'Enregistrer', async () => { await V.setLook(session, look.value()); toast('Enregistré.'); profile(); }));
}
const alive = () => session !== null;
// Dans l'espace privé : planning ou budget
let privView = 'planning';
const switcher = cur => h('div', { class: 'seg switch', role: 'group', 'aria-label': 'Mon espace privé' }, [['planning', 'Mon planning'], ['budget', 'Mon budget']].map(([v, t]) =>
  h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => { privView = v; space('prive'); } }, t)));
const ctx = { get session() { return session; }, shell, alive, oldNotes, switcher, space, home: () => accueil(ctx) };
// Notes de test de la version 0.2.0 : encore consultables, pour les supprimer.
async function oldNotes(type) {
  const notes = await V.listNotes(session, type);
  return notes.length ? h('details', null, h('summary', null, `Anciennes notes de test (${notes.length})`),
    h('ul', { class: 'notes' }, notes.map(n => h('li', null, h('p', null, n.damaged ? 'Note abîmée ou modifiée : ouverture refusée.' : n.text),
      btn('Supprimer', async () => { if (confirm('Supprimer cette note ?')) { await V.removeNote(n.id); await space(type); } }, 'link'))))) : null;
}
async function space(type) {
  if (!session.spaces[type]) return shell(type, h('h1', null, NAMES[type]), h('div', { class: 'empty' },
    h('h2', null, 'Espace fermé pour toi'),
    h('p', null, type === 'famille' ? 'Un parent doit d’abord t’ouvrir cet espace, dans Gestion.' : 'Réservé aux parents : ton profil ne possède pas la clé de cet espace.')));
  if (type === 'budget') return budget(ctx, 'budget');
  return type === 'prive' && privView === 'budget' ? budget(ctx, 'prive', ctx.switcher('budget')) : calendar(ctx, type);
}
// Sur téléphone, la feuille de partage permet de choisir « Enregistrer dans Fichiers ».
async function deliver(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] }))
    try { return await navigator.share({ files: [file] }); } catch (x) { if (x.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
async function manage() {
  const people = await V.members();
  if (!alive()) return;
  const accept = (m, role) => async () => {
    if (!confirm(role === 'parent' ? `Donner à ${m.nick} l’accès au budget commun et à la gestion ?` : `Ouvrir l’espace famille à ${m.nick} ?`)) return;
    await V.approve(session, m.id, role); toast(`Accès ouvert pour ${m.nick}.`); await manage();
  };
  const word = h('input', { id: 'wipe', autocomplete: 'off', autocapitalize: 'characters' });
  shell('gestion', back(profile), h('h1', null, 'Gestion'),
    h('section', null, h('h2', null, 'Membres'),
      h('ul', { class: 'list' }, people.map(m => h('li', null, h('span', { class: 'mini' }, disc(m.look, 36), m.nick),
        m.role === 'attente' ? h('span', { class: 'actions' }, btn('Enfant', accept(m, 'enfant')), btn('Parent', accept(m, 'parent'))) : h('span', { class: 'actions' }, h('small', null, ROLES[m.role]), m.role === 'enfant' && h('button', { type: 'button', 'aria-label': `Droits de ${m.nick}`, onclick: () => rights(ctx, m, manage) }, 'Droits'))))),
      h('p', { class: 'hint' }, 'Pour ajouter quelqu’un : le cadenas en haut à droite, puis « Créer mon profil ». Sa phrase ne passe jamais par ta session.')),
    h('section', null, h('h2', null, 'Planning'),
      h('div', { class: 'actions' }, btn('Congés', () => holidays(ctx, manage)), btn('Catégories de la famille', () => categories(ctx, 'famille', manage)))),
    DEMO && h('section', null, h('h2', null, 'Démo'), h('p', null, 'Remet la famille fictive dans son état de départ. Tes vrais profils ne sont pas touchés.'),
      btn('Réinitialiser la démo', async () => { if (confirm('Effacer tes essais dans la démo ?')) { await V.wipe(); lock(); } })),
    !DEMO && h('section', null, h('h2', null, 'Sauvegarde'),
      h('p', null, 'Le contenu reste chiffré avec les secrets de chacun. Les surnoms, les avatars, les rôles et les dates de création des profils y sont lisibles.'),
      btn('Télécharger la sauvegarde', async () => {
        await deliver(new File([await V.backup()], `foyer-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }));
      }, 'primary')),
    !DEMO && h('section', { class: 'danger' }, h('h2', null, 'Effacer cet appareil'),
      h('p', null, 'Supprime tous les profils et tous les espaces, y compris les espaces privés des autres. Fais d’abord une sauvegarde.'),
      form([h('div', { class: 'field' }, h('label', { for: 'wipe' }, 'Tape EFFACER pour confirmer'), word)], 'Tout effacer', async () => {
        if (word.value.trim() !== 'EFFACER') fail('Tape EFFACER en majuscules.');
        await V.wipe(); lock();
      })));
}
async function check() {
  const rows = await V.audit(session), raw = await V.rawStorage();
  if (!alive()) return;
  const q = h('input', { id: 'q', autocomplete: 'off' }), res = h('p', { id: 'found', role: 'status' });
  shell('controle', back(profile), h('h1', null, 'Contrôle'),
    h('section', null, h('h2', null, 'Ce que tes clés ouvrent'),
      h('p', { class: 'hint' }, 'L’app vient d’essayer d’ouvrir chaque espace de cet appareil avec tes clés.'),
      h('ul', { class: 'list' }, rows.map(r => h('li', null, h('span', null, r.owner ? `Privé de ${r.owner}` : NAMES[r.type]),
        h('span', { class: `badge ${r.opened ? 'yes' : 'no'}` }, r.opened ? 'Ouvert' : 'Refusé'))))),
    h('section', null, h('h2', null, 'Chercher dans le stockage'),
      h('p', { class: 'hint' }, 'Tape un mot écrit dans le planning ou le budget : il doit être introuvable. Un surnom, lui, sera trouvé.'),
      form([h('div', { class: 'field' }, h('label', { for: 'q' }, 'Mot à chercher'), q)], 'Chercher', () => {
        const v = q.value.trim(); if (v.length < 4) fail('Au moins 4 lettres : les textes chiffrés contiennent des suites courtes par hasard.');
        res.textContent = raw.toLowerCase().includes(v.toLowerCase()) ? `« ${v} » est lisible dans le stockage.` : `« ${v} » est introuvable.`;
      }), res),
    h('details', null, h('summary', null, 'Voir le stockage brut'), h('pre', null, raw.length > 20000 ? raw.slice(0, 20000) + '\n…' : raw)));
}

setInterval(() => { if (session && !document.hidden) tick(ctx).catch(() => {}); }, 30_000);

addEventListener('hashchange', () => location.reload());

// ---------- Démarrage
addEventListener('unhandledrejection', () => toast('Une erreur est survenue. Recharge la page et réessaie.'));
if (window.top !== window.self) {
  // Un autre site ne doit pas pouvoir afficher Foyer dans une fenêtre piégée.
  show(page(h('h1', null, 'Affichage bloqué'), h('p', null, 'Ouvre Foyer directement, pas à l’intérieur d’un autre site.')));
} else if (!globalThis.crypto?.subtle || !globalThis.indexedDB) {
  show(page(h('h1', null, 'Connexion non sécurisée'), h('p', null, 'Foyer ne fonctionne qu’en HTTPS, ou sur cet ordinateur à l’adresse http://localhost:8420.')));
} else {
  home().catch(x => show(page(h('h1', null, 'Stockage inaccessible'), h('p', null, x?.message?.startsWith('Ferme') ? x.message : 'Le navigateur bloque le stockage local. Quitte la navigation privée puis recharge la page.'))));
  const sw = navigator.serviceWorker;
  if (sw?.controller) sw.addEventListener('controllerchange', () => { stale = true; if (onHome()) location.reload(); });
  sw?.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}

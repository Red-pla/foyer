// Anniversaires, numéros utiles, favoris et droits des enfants.
import * as P from './planning.js';
import * as V from './vault.js';
import { load, opt, today } from './calendar.js';
import { guard } from './lists.js';
import { h, toast, btn, back, form, fail, field } from './ui.js';

const raw = ({ id, space, ...x }) => x;
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const RIGHTS = [['add', 'Ajouter dans les listes communes'], ['check', 'Cocher articles et tâches'], ['del', 'Modifier ou supprimer ce que les autres ont ajouté'], ['list', 'Créer une liste commune'],
  ['propose', 'Proposer un plat'], ['menus', 'Modifier directement les menus'], ['info', 'Ajouter un anniversaire ou un numéro'], ['edit', 'Modifier les anniversaires et numéros des autres']];

const next = (b, t) => { const ev = { date: `2000-${b.md}`, rep: { type: 'year' } }; for (let n = t; ; n++) if (P.hits(ev, n)) return n; };
export async function birthdays(ctx, done) {
  const d = await load(ctx), t = today(), again = () => birthdays(ctx, done);
  if (!ctx.alive()) return;
  const list = d.items.filter(i => i.k === 'bday').map(b => ({ b, n: next(b, t) })).sort((x, y) => x.n - y.n);
  ctx.shell('profil', back(done), h('h1', null, 'Anniversaires'), ctx.session.rights.info && btn('+ Anniversaire', () => editBday(ctx, null, again), 'primary'),
    list.length ? h('ul', { class: 'list card' }, list.map(({ b, n }) => h('li', null, h('span', null, b.name, h('small', null, `${P.premier(`${+b.md.slice(3)} ${MONTHS[+b.md.slice(0, 2) - 1]}`)}${b.year ? `, ${+P.ds(n).slice(0, 4) - b.year} ans` : ''}, ${n === t ? 'aujourd’hui' : n === t + 1 ? 'demain' : `dans ${n - t} jours`}`)),
      V.mayEdit(ctx.session, b) && btn('Modifier', () => editBday(ctx, b, again))))) : h('p', { class: 'empty' }, 'Aucun anniversaire pour l’instant.'));
}
export function editBday(ctx, b, done) {
  const n = h('input', { id: 'bd-name', maxlength: 40, autocomplete: 'off', value: b?.name || '' }), dd = h('select', { id: 'bd-day' }, Array.from({ length: 31 }, (_, i) => opt(i + 1, i + 1, b ? +b.md.slice(3) : 1)));
  const mm = h('select', { id: 'bd-month' }, MONTHS.map((x, i) => opt(i + 1, x, b ? +b.md.slice(0, 2) : 1))), y = h('input', { id: 'bd-year', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', value: b?.year || '' });
  const r = h('select', { id: 'bd-remind' }, [[0, 'Aucun'], [1440, 'La veille'], [10080, 'Une semaine avant']].map(([v, x]) => opt(v, x, b?.remind ?? 1440)));
  ctx.shell('profil', back(done), h('h1', null, b ? 'Modifier' : 'Nouvel anniversaire'), form([field('bd-name', 'Prénom', n), h('div', { class: 'duo' }, field('bd-day', 'Jour', dd), field('bd-month', 'Mois', mm)), field('bd-year', 'Année (facultative)', y, 'Sert seulement à calculer l’âge.'), field('bd-remind', 'Rappel (app ouverte seulement)', r)], 'Enregistrer', async () => {
    const name = n.value.trim() || fail('Donne un prénom.'), md = `${String(mm.value).padStart(2, '0')}-${String(dd.value).padStart(2, '0')}`, year = y.value.trim() ? +y.value : null;
    if (+dd.value > P.monthLen(2000, mm.value - 1)) fail('Cette date n’existe pas.');
    if (year !== null && (!Number.isInteger(year) || year < 1900 || `${year}-${md}` > P.ds(today()))) fail('Vérifie l’année, en 4 chiffres.');
    if (year && md === '02-29' && P.monthLen(year, 1) < 29) fail('Cette année-là n’a pas de 29 février.');
    await V.saveItems(ctx.session, { puts: [{ id: b?.id, space: 'famille', data: { k: 'bday', by: ctx.session.id, ...(b ? raw(b) : {}), name, md, year, remind: +r.value } }] }); toast('Enregistré.'); await done();
  }), b && btn('Supprimer', guard(async () => { if (confirm(`Supprimer l’anniversaire de ${b.name} ?`)) { await V.saveItems(ctx.session, { dels: [b.id] }); await done(); } }), 'bad'));
}

const dial = p => p.replace(/(?!^\+)[^0-9]/g, '');
export async function phones(ctx, done) {
  const d = await load(ctx), again = () => phones(ctx, done), list = d.items.filter(i => i.k === 'tel').sort((a, b) => a.name.localeCompare(b.name));
  if (!ctx.alive()) return;
  const row = (x, extra) => h('li', null, h('span', null, x.name, h('small', null, [x.phone, x.note].filter(Boolean).join(', '))), h('span', { class: 'actions' }, extra, h('a', { class: 'call', href: `tel:${dial(x.phone)}`, 'aria-label': `Appeler ${x.name}` }, 'Appeler')));
  ctx.shell('profil', back(done), h('h1', null, 'Numéros utiles'), h('p', { class: 'hint' }, 'Visibles par toute la famille. N’y mets ni code d’alarme, ni mot de passe.'),
    h('ul', { class: 'list card' }, row({ name: 'Urgences', phone: '112' }), row({ name: 'Centre Antipoisons', phone: '070 245 245' }), list.map(x => row(x, V.mayEdit(ctx.session, x) && btn('Modifier', () => editPhone(ctx, x, again))))),
    ctx.session.rights.info && btn('+ Numéro', () => editPhone(ctx, null, again), 'primary'));
}
function editPhone(ctx, x, done) {
  const n = h('input', { id: 'tel-name', maxlength: 40, autocomplete: 'off', value: x?.name || '' }), p = h('input', { id: 'tel-phone', type: 'tel', maxlength: 24, autocomplete: 'off', value: x?.phone || '' }), t = h('input', { id: 'tel-note', maxlength: 80, autocomplete: 'off', value: x?.note || '' });
  ctx.shell('profil', back(done), h('h1', null, x ? 'Modifier' : 'Nouveau numéro'), form([field('tel-name', 'Nom', n), field('tel-phone', 'Téléphone', p), field('tel-note', 'Note (facultative)', t)], 'Enregistrer', async () => {
    const name = n.value.trim() || fail('Donne un nom.'), phone = p.value.trim(); if (!/^\+?[0-9 ()./-]{3,24}$/.test(phone) || dial(phone).length < 3) fail('Numéro illisible.');
    await V.saveItems(ctx.session, { puts: [{ id: x?.id, space: 'famille', data: { k: 'tel', by: ctx.session.id, ...(x ? raw(x) : {}), name, phone, note: t.value.trim() } }] }); toast('Enregistré.'); await done();
  }), x && btn('Supprimer', guard(async () => { if (confirm(`Supprimer « ${x.name} » ?`)) { await V.saveItems(ctx.session, { dels: [x.id] }); await done(); } }), 'bad'));
}

export async function favorites(ctx, done) {
  const d = await load(ctx), again = () => favorites(ctx, done), list = d.items.filter(i => i.k === 'fav');
  if (!ctx.alive()) return;
  ctx.shell('profil', back(done), h('h1', null, 'Mes favoris'), h('p', { class: 'hint' }, 'Visibles par toi seulement. Ils apparaissent en haut du formulaire quand tu ajoutes un événement.'),
    list.length ? h('ul', { class: 'list card' }, list.map(x => h('li', null, h('span', null, x.ev.title, h('small', null, x.ev.allDay ? 'Journée entière' : [x.ev.start, x.ev.stop].filter(Boolean).join(' – '))), btn('Retirer', guard(async () => { await V.saveItems(ctx.session, { dels: [x.id] }); await again(); })))))
      : h('p', { class: 'empty' }, 'Ouvre un événement, puis touche « Enregistrer comme favori ».'));
}

export async function rights(ctx, member, done) {
  const d = await load(ctx), cur = d.items.find(i => i.k === 'rights' && i.who === member.id), v = { ...V.RIGHTS, ...cur?.r };
  if (!ctx.alive()) return;
  const boxes = RIGHTS.map(([k, t]) => ({ k, t, box: h('input', { type: 'checkbox', id: `r-${k}`, checked: !!v[k] }) }));
  ctx.shell('gestion', back(done), h('h1', null, `Droits ${/^[aeiouyhéèêî]/i.test(member.nick) ? 'd’' : 'de '}${member.nick}`), form([h('section', null, boxes.map(b => h('div', { class: 'check' }, b.box, h('label', { for: b.box.id }, b.t))))], 'Enregistrer', async () => {
    await V.saveItems(ctx.session, { puts: [{ id: cur?.id, space: 'famille', data: { k: 'rights', who: member.id, r: Object.fromEntries(boxes.map(b => [b.k, b.box.checked])) } }] }); toast('Droits enregistrés.'); await done();
  }), h('p', { class: 'hint' }, 'Toujours permis : modifier ou supprimer ce qu’on a ajouté soi-même. Le budget commun et la gestion restent réservés aux parents.'));
}
export async function myRights(ctx, done) {
  await load(ctx); if (!ctx.alive()) return; // relit les droits enregistrés
  ctx.shell('profil', back(done), h('h1', null, 'Mes droits'), h('ul', { class: 'list card' }, RIGHTS.map(([k, t]) => h('li', null, h('span', null, t), h('span', { class: `badge ${ctx.session.rights[k] ? 'yes' : 'no'}` }, ctx.session.rights[k] ? 'Oui' : 'Non')))), h('p', { class: 'hint' }, 'Un parent peut les changer dans Gestion.'));
}

// Mode démo : famille fictive, ouverte sans taper de phrase secrète.
// Il utilise une base séparée (« foyer-demo ») : les vrais profils gardent toujours leur phrase.
// Ses phrases, tirées au hasard, sont gardées en clair ici. Ne jamais y mettre de vraies données.
import * as V from './vault.js';
import * as P from './planning.js';
import * as B from './budget.js';
import { guessAisle } from './food.js';
import { newPhrase, newCode } from './crypto.js';

const KEY = 'foyer-demo-phrases-4';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const demoPhrase = id => saved()[id];
export const complete = people => people.length === 4 && people.every(p => p.role !== 'attente' && demoPhrase(p.id));
export function switchMode(on) {
  history.replaceState(null, '', on ? '#demo' : location.pathname);
  location.reload();
}

export async function buildDemo() {
  await V.wipe();
  const ids = {}, phrases = {};
  for (const [i, nick] of ['Alex', 'Sam', 'Lou', 'Max'].entries()) {
    const phrase = newPhrase();
    ids[nick] = await V.createProfile(nick, phrase, newCode(), i === 0);
    phrases[ids[nick]] = phrase;
  }
  localStorage.setItem(KEY, JSON.stringify(phrases));
  const alex = await V.unlock(ids.Alex, phrases[ids.Alex]);
  for (const [nick, role] of [['Sam', 'parent'], ['Lou', 'enfant'], ['Max', 'enfant']]) await V.approve(alex, ids[nick], role);

  const mon = P.monday(Math.floor(P.wallNow() / P.DAY)), day = n => P.ds(mon + n);
  const ev = (by, title, cat, date, start, stop, more = {}) => ({ k: 'event', by, title, cat, date, end: date, allDay: !start, start, stop, people: [], lead: '', remind: 0, place: '', note: '', rep: null, ex: {}, ...more });
  const week = (days, pause = true) => ({ type: 'week', every: 1, days, until: null, pause });
  const { Alex, Sam, Lou, Max } = ids, busyId = V.newId();
  const gift = ev(Alex, 'Acheter le cadeau de Lou', 'autre', day(3), '12:00', '13:00', { people: [Alex], place: 'Magasin fictif' });
  const fam = [
    ev(Alex, 'École', 'ecole', day(0), '08:30', '15:30', { people: [Lou, Max], rep: week([0, 1, 2, 3, 4]) }),
    ev(Alex, 'Foot', 'sport', day(2), '17:30', '19:00', { people: [Max], lead: '?', rep: week([2]), place: 'Terrain fictif' }),
    ev(Sam, 'Piano', 'musique', day(1), '17:00', '17:45', { people: [Lou], lead: Sam, rep: week([1]) }),
    ev(Sam, 'Travail', 'travail', day(0), '07:00', '15:00', { rep: { type: 'cycle', every: 1, until: null, pause: false, slots: [{ person: Sam }, { person: Sam }, { person: Sam }, null, null] } }),
    ev(Alex, 'Dentiste', 'sante', day(4), '16:30', '17:00', { people: [Lou], lead: Alex, remind: 1440 }),
    ev(Alex, 'Réunion', 'travail', day(4), '16:00', '17:30', { people: [Alex] }),
    ev(Lou, 'Fête chez une amie', 'autre', day(5), '14:00', '18:00', { people: [Lou], lead: '?' }),
    { k: 'hol', name: 'Congé fictif', from: day(14), to: day(18) }, P.busyOf(gift, Alex)];
  await V.saveItems(alex, { puts: [...fam.map((data, i) => ({ space: 'famille', data, ...(i === fam.length - 1 && { id: busyId }) })), { space: 'prive', data: { ...gift, busyId } }] });
  // Budget : ce mois-ci et le précédent
  const now = P.ds(Math.floor(P.wallNow() / P.DAY)), i = B.mi(now), prev = B.ms(i - 1), cur = B.ms(i), at = d => `${cur}-${String(Math.min(d, +now.slice(8))).padStart(2, '0')}`;
  const op = (cents, cat, date, note, payer = '', kind = 'out') => ({ k: 'op', kind, cents, cat, date, payer, note, by: Alex }), env = (cat, cents, carry = false) => ({ k: 'env', cat, month: prev, cents, carry });
  const fix = (name, cents, cat, date, more = {}) => ({ k: 'fix', kind: 'out', name, cents, cat, date, every: 1, until: null, smooth: false, payer: '', since: `${cur}-01`, skip: [], ...more });
  const loyer = V.newId(), giveId = V.newId(), common = [
    op(240000, 'salaire', `${prev}-01`, 'Salaire fictif', Alex, 'in'), op(95000, 'logement', `${prev}-03`, 'Loyer fictif'), op(41260, 'courses', `${prev}-12`, 'Supermarché'), op(6500, 'loisirs', `${prev}-20`, 'Cinéma'),
    op(240000, 'salaire', at(1), 'Salaire fictif', Alex, 'in'), { ...op(95000, 'logement', at(3), 'Loyer fictif'), fix: loyer, fixMonth: cur }, op(8240, 'courses', at(4), 'Supermarché', Alex), op(26575, 'courses', at(15), 'Courses du mois', Sam), op(11200, 'loisirs', at(18), 'Parc fictif', Sam), op(4500, 'transport', at(20), 'Essence'),
    env('courses', 40000), env('loisirs', 10000), env('vacances', 15000, true), fix('Énergie fictive', 14500, 'energie', `${cur}-28`), fix('Assurance voiture', 60000, 'assurances', `${B.ms(i + 3)}-10`, { every: 12, smooth: true })];
  await V.saveItems(alex, { puts: [...common.map(data => ({ space: 'budget', data })), { id: loyer, space: 'budget', data: fix('Loyer fictif', 95000, 'logement', `${cur}-03`) },
    { id: giveId, space: 'budget', data: { ...op(20000, 'versement', at(2), '', Alex, 'in'), gift: true } }, { space: 'prive', data: { ...op(20000, 'versement', at(2), 'Ma part'), giveId } }] });
  // Listes, menus, anniversaires et numéros
  const t0 = P.dn(now), stamp = new Date().toISOString(), li = (by, list, text, more = {}) => ({ k: 'li', list, text, qty: '', done: false, by, at: stamp, ...(list === 'courses' && { aisle: guessAisle(text) }), ...more });
  const pasta = V.newId(), soup = V.newId(), omelet = V.newId(), meal = (n, slot, text, dish = null, more = {}) => ({ k: 'meal', date: P.ds(t0 + n), slot, text, dish, status: 'ok', by: Alex, ...more });
  const dish = (id, name, ings) => ({ id, data: { k: 'dish', name, by: Alex, ings: ings.map(([q, x]) => ({ q, t: x })) } });
  const more = [li(Alex, 'courses', 'Lait', { qty: '2' }), li(Alex, 'courses', 'Pain'), li(Sam, 'courses', 'Pommes', { qty: '1 kg' }), li(Sam, 'courses', 'Dentifrice'), li(Alex, 'courses', 'Jus d’orange', { done: true, doneAt: now }),
    li(Alex, 'taches', 'Sortir les poubelles', { due: now, anchor: now, rep: 'week', lead: Sam }), li(Alex, 'taches', 'Ranger la chambre', { due: now, lead: Max }), li(Sam, 'taches', 'Réserver les vacances'),
    meal(0, 'soir', 'Pâtes aux légumes', pasta), meal(1, 'midi', 'Soupe de carottes', soup), meal(1, 'soir', 'Omelette', omelet), { k: 'mrep', slot: 'matin', days: [0, 1, 2, 3, 4], from: P.ds(mon - 7), text: 'Céréales et fruits', dish: null, by: Alex },
    { k: 'bday', name: 'Mamie', md: P.ds(t0 + 5).slice(5), year: 1950, remind: 10080, by: Alex }, { k: 'tel', name: 'École fictive', phone: '000 00 00 00', note: 'numéro inventé', by: Alex }];
  await V.saveItems(alex, { puts: [dish(pasta, 'Pâtes aux légumes', [['400 g', 'pâtes'], ['2', 'courgettes'], ['', 'parmesan']]), dish(soup, 'Soupe de carottes', [['1 kg', 'carottes'], ['2', 'oignons']]), dish(omelet, 'Omelette', [['6', 'œufs'], ['1', 'oignon']]),
    ...more.map(data => ({ data }))].map(x => ({ space: 'famille', ...x })) });
  const lou = await V.unlock(Lou, phrases[Lou]);
  await V.saveItems(lou, { puts: [{ space: 'famille', data: meal(2, 'soir', 'Crêpes', null, { status: 'prop', by: Lou }) }, { space: 'prive', data: ev(Lou, 'Écrire dans mon journal', 'autre', day(6), '20:00', '', { people: [Lou] }) },
    ...[[2000, 'revenu', at(1), 'Argent de poche', 'in'], [650, 'loisirs', at(5), 'Bande dessinée', 'out']].map(([cents, cat, date, note, kind]) => ({ space: 'prive', data: { ...op(cents, cat, date, note, '', kind), by: Lou } }))] });
}

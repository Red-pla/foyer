// Calculs des listes et des menus : aucune donnée enregistrée, aucun écran ici.
import { dn, ds, dow, hits } from './planning.js';
export const AISLES = [['fruits', 'Fruits et légumes'], ['frais', 'Frais'], ['epicerie', 'Épicerie'], ['boissons', 'Boissons'], ['hygiene', 'Hygiène'], ['maison', 'Maison'], ['autre', 'Autre']].map(([ref, name]) => ({ ref, name }));
export const norm = s => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
// Comparaison tolérante : « Tomate » et « tomates » sont le même article
export const same = s => norm(s).split(' ').map(w => w.length > 3 ? w.replace(/[sx]$/, '') : w).join(' ');
const WORDS = {
  fruits: 'pomme banane poire orange citron fraise raisin kiwi tomate carotte oignon ail salade courgette poireau concombre champignon poivron brocoli chou epinard haricot avocat legume fruit echalote persil basilic aubergine celeri navet',
  frais: 'lait beurre fromage yaourt creme oeuf jambon poulet viande boeuf porc saucisse poisson saumon lardon hache mozzarella parmesan gruyere feta dinde',
  epicerie: 'pate riz farine sucre sel poivre huile vinaigre cereale pain biscuit chocolat confiture miel conserve thon sauce moutarde ketchup cafe the soupe semoule quinoa lentille chips epice',
  boissons: 'eau jus limonade soda biere vin sirop',
  hygiene: 'savon shampoing dentifrice brosse mouchoir deodorant coton rasoir lange couche gel',
  maison: 'lessive eponge poubelle ampoule pile essuie nettoyant aluminium torchon bougie' };
export function guessAisle(text) {
  const w = same(text).split(/[ ’']/);
  for (const x of w) for (const [ref, list] of Object.entries(WORDS)) if (list.split(' ').includes(x)) return ref;
  return 'autre';
}
// « 2 citrons », « 500 g farine » -> quantité et nom
export function splitQty(text) {
  const t = text.trim().replace(/\s+/g, ' '), m = /^(\d{1,5}(?:[.,]\d{1,2})?) ?(kg|g|l|cl|ml|x)? (?:de |d[’'])?(\S.*)$/i.exec(t);
  return m ? { text: m[3], qty: m[1].replace('.', ',') + (m[2] && m[2].toLowerCase() !== 'x' ? ` ${m[2].toLowerCase()}` : '') } : { text: t, qty: '' };
}
const UNIT = { '': ['', 1], g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], l: ['ml', 1000] };
export function addQty(a, b) {
  if (!a || !b) return a || b || '';
  const p = s => { const m = /^(\d+(?:,\d+)?) ?(kg|g|cl|ml|l)?$/.exec(s.trim()); return m && { n: +m[1].replace(',', '.') * UNIT[m[2] || ''][1], u: UNIT[m[2] || ''][0], raw: m[2] || '' }; };
  const x = p(a), y = p(b);
  if (!x || !y || x.u !== y.u) return `${a} + ${b}`;
  const n = Math.round((x.n + y.n) * 100) / 100, f = (v, u) => `${String(Math.round(v * 1000) / 1000).replace('.', ',')}${u && ` ${u}`}`;
  return x.raw === y.raw ? f(n / UNIT[x.raw][1], x.raw) : n >= 1000 ? f(n / 1000, x.u === 'g' ? 'kg' : 'l') : f(n, x.u);
}

// ---------- Tâches répétées : cochée, une tâche passe à sa prochaine date
export const isDone = (it, t) => !!it.done || it.lastDone === ds(t);
export function toggle(it, t, me) {
  if (!it.rep) return { ...it, done: !it.done, doneAt: it.done ? null : ds(t), doneBy: it.done ? null : me };
  if (it.lastDone === ds(t)) return { ...it, due: it.prevDue, lastDone: null, doneBy: null };
  return { ...it, prevDue: it.due, due: nextDue(it, t), lastDone: ds(t), doneBy: me };
}
export function nextDue(it, t) {
  const ev = { date: it.anchor, rep: { type: it.rep === 'week2' ? 'week' : it.rep, every: it.rep === 'week2' ? 2 : 1, days: [dow(dn(it.anchor))] } };
  for (let n = Math.max(t, dn(it.due)) + 1; ; n++) if (hits(ev, n)) return ds(n);
}

// ---------- Menus
export const SLOTS = [['matin', 'Petit déjeuner'], ['midi', 'Midi'], ['soir', 'Soir']];
export const dishName = (m, dishes) => dishes.find(x => x.id === m.dish)?.name || m.text;
// Repas d'une case : le choix du jour d'abord, sinon le repas habituel. null = rien.
export function mealAt(f, n, slot) {
  const d = ds(n), own = f.meals.find(m => m.status === 'ok' && m.date === d && m.slot === slot);
  if (own) return own.text ? own : null;
  const r = f.reps.filter(r => r.slot === slot && r.from <= d && r.days.includes(dow(n))).sort((a, b) => b.from.localeCompare(a.from))[0];
  return r ? { ...r, usual: true } : null;
}
export function nextMeal(f, now) {
  const t = Math.floor(now / 1440), h = (now - t * 1440) / 60, start = h < 10 ? 0 : h < 14 ? 1 : h < 21 ? 2 : 3;
  const names = ['Ce matin', 'Ce midi', 'Ce soir', 'Demain matin'];
  for (let i = start; i < 4; i++) { const m = mealAt(f, t + (i === 3 ? 1 : 0), SLOTS[i % 3][0]); if (m) return { when: names[i], meal: m }; }
  return null;
}
// Ingrédients des repas prévus de a à b, regroupés
export function ingredients(f, a, b) {
  const out = new Map();
  for (let n = a; n <= b; n++) for (const [slot] of SLOTS) {
    const m = mealAt(f, n, slot), dish = m && f.dishes.find(x => x.id === m.dish);
    for (const i of dish?.ings || []) { const k = same(i.t), o = out.get(k); out.set(k, o ? { ...o, q: addQty(o.q, i.q) } : { t: i.t, q: i.q }); }
  }
  return [...out.values()];
}
export const de = name => /^[aeiouyhàâéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`;

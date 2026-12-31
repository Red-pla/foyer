// Calculs du budget. Tous les montants sont des centimes entiers : aucune erreur d'arrondi possible.
import { monthLen } from './planning.js';
export const MAX = 1_000_000_000; // 10 millions d'euros
export const mi = s => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1; // mois -> numéro
export const ms = i => `${String(Math.floor(i / 12)).padStart(4, '0')}-${String(i % 12 + 1).padStart(2, '0')}`;
export const inMonth = (d, i) => mi(d) === i;

// « 12,50 », « 1 234,5 », « 1.234,56 », « 12.50 € » -> centimes. null si illisible ou ambigu.
export function parse(text) {
  let t = String(text).replace(/[\s\u00a0\u202f€]/g, '');
  const c = t.lastIndexOf(','), p = t.lastIndexOf('.');
  if (c >= 0 && p >= 0) {
    const [dec, tho] = c > p ? [',', '.'] : ['.', ','], [int, ...rest] = t.split(dec);
    if (rest.length !== 1 || !new RegExp(`^\\d{1,3}(\\${tho}\\d{3})+$`).test(int)) return null;
    t = int.split(tho).join('') + '.' + rest[0];
  } else t = t.replace(',', '.');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const cents = +m[1] * 100 + +(m[2] || '').padEnd(2, '0');
  return cents > 0 && cents <= MAX ? cents : null;
}
const EUR = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });
export const euro = c => EUR.format(c / 100);
export const plain = c => (c / 100).toFixed(2).replace('.', ',');
export const sum = (list, f = x => x.cents) => list.reduce((a, x) => a + f(x), 0);

// ---------- Charges fixes. Au plus une échéance par mois : « fix + mois » l'identifie.
export function dueIn(f, i) {
  const s = mi(f.date);
  if (i < s || (i - s) % f.every !== 0) return null;
  const day = Math.min(+f.date.slice(8), monthLen(Math.floor(i / 12), i % 12)), d = `${ms(i)}-${String(day).padStart(2, '0')}`;
  return f.until && d > f.until ? null : d;
}
// Échéances d'un mois encore à confirmer. Rien n'est réclamé avant le mois d'ajout de la charge.
export function pending(fixes, ops, i) {
  return fixes.flatMap(f => {
    const date = i >= mi(f.since) ? dueIn(f, i) : null;
    if (!date || f.skip?.includes(ms(i)) || ops.some(o => o.fix === f.id && o.fixMonth === ms(i))) return [];
    return [{ f, date, month: ms(i), cents: f.cents, kind: f.kind }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}
export const late = (fixes, ops, now) => {
  const out = [];
  for (let i = now - 24; i < now; i++) out.push(...pending(fixes, ops, i));
  return out;
};
export function nextDue(f, ops, from) {
  for (let i = Math.max(from, mi(f.date)); i <= Math.max(from, mi(f.date)) + 12; i++) {
    const d = dueIn(f, i);
    if (d && !f.skip?.includes(ms(i)) && !ops.some(o => o.fix === f.id && o.fixMonth === ms(i))) return d;
  }
  return null;
}
// Part mensuelle d'une charge lissée. La somme sur un cycle redonne exactement le montant.
export const smoothed = f => f.kind === 'out' && f.smooth && f.every > 1;
export function share(f, i) {
  if (!smoothed(f) || i < mi(f.since) || (f.until && i > mi(f.until))) return 0;
  const k = (((i - mi(f.date) - 1) % f.every) + f.every) % f.every; // le mois de l'échéance ferme le cycle
  return Math.floor((k + 1) * f.cents / f.every) - Math.floor(k * f.cents / f.every);
}

// ---------- Mois
export function month(d, i, now) {
  const ops = d.ops.filter(o => inMonth(o.date, i)), of = k => sum(ops.filter(o => o.kind === k));
  const todo = pending(d.fixes, d.ops, i), overdue = i === now ? late(d.fixes, d.ops, now) : [];
  const smooth = new Set(d.fixes.filter(smoothed).map(f => f.id)), prov = sum(d.fixes, f => share(f, i));
  const income = of('in'), spent = of('out'), all = [...todo, ...overdue];
  const expected = sum(all.filter(x => x.kind === 'in')) - sum(all.filter(x => x.kind === 'out' && !smooth.has(x.f.id)));
  // Une charge lissée compte pour sa part mensuelle, que l'échéance tombe ce mois-ci ou non.
  const paidSmooth = sum(ops.filter(o => o.kind === 'out' && smooth.has(o.fix)));
  return { ops, income, spent, left: income - spent, todo, overdue, prov, forecast: income - spent + paidSmooth + expected - prov };
}
export const spentUntil = (ops, i, day) => sum(ops.filter(o => o.kind === 'out' && inMonth(o.date, i) && +o.date.slice(8) <= day));

// ---------- Enveloppes : le dernier réglage vaut pour les mois suivants. 0 = plus d'enveloppe.
export function envelope(envs, ops, cat, i) {
  const mine = envs.filter(e => e.cat === cat && mi(e.month) <= i).sort((a, b) => a.month.localeCompare(b.month));
  if (!mine.length) return null;
  let rest = null, out = null;
  for (let m = mi(mine[0].month); m <= i; m++) {
    const e = mine.filter(x => mi(x.month) <= m).at(-1);
    if (!e.cents) { rest = null; out = null; continue; }
    const carried = e.carry && rest !== null ? rest : 0, spent = sum(ops.filter(o => o.kind === 'out' && o.cat === cat && inMonth(o.date, m)));
    const total = e.cents + carried;
    rest = total - spent;
    out = { cents: e.cents, carry: e.carry, carried, total, spent, left: rest, state: rest < 0 ? 'over' : spent * 5 >= total * 4 ? 'near' : 'ok' };
  }
  return out;
}

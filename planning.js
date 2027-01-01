// Calculs du planning : aucune donnée enregistrée, aucun écran ici.
// Dates et heures sont celles de l'horloge murale (jamais converties en UTC) :
// un cours à 18 h reste à 18 h après un changement d'heure.
export const DAY = 1440; // minutes
const mod = (a, b) => ((a % b) + b) % b;
export const dn = s => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5; // date -> numéro de jour
export const ds = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const dow = n => mod(n + 3, 7); // 0 = lundi
export const monday = n => n - dow(n);
const parts = n => { const d = new Date(n * 864e5); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; };
export const monthLen = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const hhmm = m => `${String(Math.floor(mod(m, DAY) / 60)).padStart(2, '0')}:${String(mod(m, 60)).padStart(2, '0')}`;
export const wallNow = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 6e4 + d.getHours() * 60 + d.getMinutes();

// Case du cycle pour un jour donné, échanges compris. null = rien ce jour-là.
export function slotAt(ev, n) {
  const x = ev.ex?.[ds(n)];
  if (x && x.slot !== undefined) return x.slot;
  return ev.rep.slots[mod(n - dn(ev.date), ev.rep.slots.length)] ?? null;
}
// Bornes de la répétition, sans regarder le motif.
export const inRange = (ev, n) => n >= dn(ev.date) && !(ev.rep?.until && n > dn(ev.rep.until));

// Les 10 jours fériés légaux belges. Ceux liés à Pâques sont calculés (algorithme de Meeus).
const FIXED = { '01-01': 'Jour de l’An', '05-01': 'Fête du Travail', '07-21': 'Fête nationale', '08-15': 'Assomption', '11-01': 'Toussaint', '11-11': 'Armistice', '12-25': 'Noël' };
const easters = {};
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), i = (19 * a + b - d - g + 15) % 30;
  const k = (32 + 2 * e + 2 * Math.floor(c / 4) - i - c % 4) % 7, m = Math.floor((a + 11 * i + 22 * k) / 451), x = i + k - 7 * m + 114;
  return easters[y] ??= Date.UTC(y, Math.floor(x / 31) - 1, x % 31 + 1) / 864e5;
}
export function publicHoliday(n) {
  const d = ds(n), e = n - easter(+d.slice(0, 4));
  return FIXED[d.slice(5)] || { 1: 'Lundi de Pâques', 39: 'Ascension', 50: 'Lundi de Pentecôte' }[e] || null;
}
// « 1 janvier » s'écrit « 1er janvier »
export const premier = s => s.replace(/(^|[^\d])1(?= [a-zéû]|$)/, (_, x) => `${x}1er`);

// La répétition tombe-t-elle ce jour-là ?
export function hits(ev, n) {
  const s = dn(ev.date), r = ev.rep;
  if (!inRange(ev, n)) return false;
  if (!r) return n === s;
  const every = r.every || 1, [y, m, d] = parts(n), [y0, m0, d0] = parts(s);
  const sameDay = d === Math.min(d0, monthLen(y, m)); // le 31 devient le dernier jour des mois plus courts
  switch (r.type) {
    case 'day': return (n - s) % every === 0;
    case 'week': return r.days.includes(dow(n)) && ((monday(n) - monday(s)) / 7) % every === 0;
    case 'month': return sameDay && ((y - y0) * 12 + m - m0) % every === 0;
    case 'year': return sameDay && m === m0 && (y - y0) % every === 0;
    case 'cycle': return slotAt(ev, n) != null;
  }
  return false;
}
const paused = (ev, n, hols) => !!ev.rep?.pause && (!!publicHoliday(n) || hols.some(h => n >= dn(h.from) && n <= dn(h.to)));

// Toutes les occurrences d'un événement qui touchent les jours a..b (inclus).
export function occurrences(ev, a, b, hols = []) {
  const s = dn(ev.date), span = ev.allDay ? dn(ev.end) - s : 0, days = new Set();
  if (!ev.rep) days.add(s);
  else for (let n = Math.max(s, a - span - 1); n <= b; n++) days.add(n);
  for (const k of Object.keys(ev.ex || {})) days.add(dn(k)); // une date déplacée peut venir d'ailleurs
  const out = [];
  for (const n of days) {
    const x = ev.ex?.[ds(n)];
    if (x?.off || !hits(ev, n) || paused(ev, n, hols)) continue;
    const o = { ...ev, date: ds(n), end: ds(n + span), ...x, key: ds(n), ev };
    o.slot = ev.rep?.type === 'cycle' ? slotAt(ev, n) : null;
    o.moved = !!x && Object.keys(x).some(k => k !== 'slot');
    const d = dn(o.date);
    if (o.allDay) { o.s = d * DAY; o.e = (dn(o.end) + 1) * DAY; }
    else {
      o.s = d * DAY + mins(o.start);
      o.e = o.stop ? d * DAY + mins(o.stop) + (o.stop <= o.start ? DAY : 0) : o.s + 1; // fin avant début = le lendemain
    }
    if (o.s < (b + 1) * DAY && o.e > a * DAY) out.push(o);
  }
  return out;
}
export function expand(events, a, b, hols) {
  const out = [];
  for (const ev of events) try { out.push(...occurrences(ev, a, b, hols)); } catch { /* élément illisible ignoré */ }
  return out.sort((x, y) => (y.allDay ? 1 : 0) - (x.allDay ? 1 : 0) || x.s - y.s || String(x.title).localeCompare(String(y.title)));
}
export const touches = (o, n) => o.s < (n + 1) * DAY && o.e > n * DAY;

// Personnes concernées : participants, responsable, personne du cycle, ou auteur d'un créneau « Occupé »
export const involved = o => [...new Set([...(o.people || []), o.lead, o.slot?.person, o.who].filter(x => x && x !== '?'))];
// Les journées entières (anniversaire, « chez Alex ») ne créent pas de conflit.
export function clash(a, b) {
  if (a.allDay || b.allDay || a.ev === b.ev || a.s >= b.e || b.s >= a.e) return [];
  const who = involved(b);
  return involved(a).filter(p => who.includes(p));
}

// Échange de deux jours d'un cycle, sans décaler la suite.
export function swapDays(ev, d1, d2) {
  const a = slotAt(ev, dn(d1)), b = slotAt(ev, dn(d2)), ex = { ...ev.ex };
  ex[d1] = { ...ex[d1], slot: b }; ex[d2] = { ...ex[d2], slot: a };
  return { ...ev, ex };
}
export const resetCycle = ev => {
  const ex = {};
  for (const [k, { slot, ...rest }] of Object.entries(ev.ex || {})) if (Object.keys(rest).length) ex[k] = rest;
  return { ...ev, ex };
};
export const anyLeft = (ev, hols) => {
  const s = dn(ev.date), end = ev.rep?.until ? dn(ev.rep.until) : s + 800;
  return occurrences(ev, s, Math.min(end, s + 4000), hols).length > 0 || Object.values(ev.ex || {}).some(x => x.date);
};

// Version « Occupé » d'un événement privé : horaires seulement. Liste blanche : rien d'autre ne sort.
const TIME = ['date', 'end', 'allDay', 'start', 'stop', 'off'];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
export function busyOf(ev, who) {
  const ex = {};
  for (const [k, x] of Object.entries(ev.ex || {})) {
    const y = pick(x, TIME);
    if (x.slot !== undefined) y.slot = x.slot ? {} : null;
    if (Object.keys(y).length) ex[k] = y;
  }
  return { k: 'busy', who, ...pick(ev, ['date', 'end', 'allDay', 'start', 'stop']), ex,
    rep: ev.rep ? { ...pick(ev.rep, ['type', 'every', 'days', 'until', 'pause']), ...(ev.rep.slots && { slots: ev.rep.slots.map(x => x ? {} : null) }) } : null };
}

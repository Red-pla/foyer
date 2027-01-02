// Écrans du planning.
import * as P from './planning.js';
import * as V from './vault.js';
import { de } from './food.js';
import { editBday } from './info.js';
import { disc, paint, tint } from './look.js';
import { h, toast, btn, back, form, fail, field, secretInput } from './ui.js';

export const COLORS = ['Bleu', 'Orange', 'Violet', 'Vert', 'Rouge', 'Indigo', 'Ocre', 'Turquoise', 'Rose', 'Gris'];
const DEFAULTS = [['ecole', 'École', 0], ['garde', 'Garde', 2], ['sport', 'Sport', 3], ['musique', 'Musique', 8], ['travail', 'Travail', 9],
  ['sante', 'Santé', 4], ['repas', 'Repas', 1], ['maison', 'Maison', 7], ['autre', 'Autre', 6]];
const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const LETTERS = 'LMMJVSD';
const REMIND = [['', 'Aucun'], ['10', '10 minutes avant'], ['30', '30 minutes avant'], ['60', '1 heure avant'], ['1440', 'La veille']];
export const st = { view: 'jour', day: null, person: '', priv: true };

export const today = () => Math.floor(P.wallNow() / P.DAY);
const fmt = (n, o) => P.premier(new Date(n * 864e5).toLocaleDateString('fr-BE', { timeZone: 'UTC', ...o }));
export const long = n => fmt(n, { weekday: 'long', day: 'numeric', month: 'long' });
const short = d => fmt(P.dn(d), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const opt = (v, label, cur) => h('option', { value: v, selected: String(v) === String(cur ?? '') }, label);

export async function load(ctx) {
  const [{ items, damaged }, people] = await Promise.all([V.listItems(ctx.session), V.members()]);
  const custom = items.filter(i => i.k === 'cat'), byCid = Object.fromEntries(custom.filter(c => c.cid).map(c => [c.cid, c]));
  const cats = DEFAULTS.map(([cid, name, color]) => ({ name, color, ...byCid[cid], id: byCid[cid]?.id, ref: cid, cid, space: 'famille' }))
    .concat(custom.filter(c => !c.cid).sort((a, b) => a.name.localeCompare(b.name)).map(c => ({ ...c, ref: c.id })));
  const members = people.filter(p => p.role !== 'attente' || p.id === ctx.session.id);
  return { items, damaged, cats, members, hols: items.filter(i => i.k === 'hol').sort((a, b) => a.from.localeCompare(b.from)),
    events: items.filter(i => i.k === 'event'), favs: items.filter(i => i.k === 'fav'),
    // Un anniversaire se comporte comme un événement annuel d'une journée
    bdays: items.filter(i => i.k === 'bday').map(b => ({ ...b, title: b.name, date: `${b.year || 2000}-${b.md}`, end: `${b.year || 2000}-${b.md}`, allDay: true, rep: { type: 'year' }, lead: '', born: b })), busy: items.filter(i => i.k === 'busy'),
    cat: ref => cats.find(c => c.ref === ref) || cats.find(c => c.ref === 'autre'),
    look: id => members.find(m => m.id === id)?.look || { a: 1, c: 5 },
    nick: id => members.find(m => m.id === id)?.nick || 'Ancien membre' };
}
// Ce que voit la personne connectée. Son propre « Occupé » est remplacé par l'événement réel.
export function visible(ctx, d, scope) {
  const mine = d.events.filter(e => e.space === 'prive');
  if (scope === 'prive') return mine;
  const own = st.priv ? new Set(mine.map(e => e.busyId)) : new Set();
  return [...d.events.filter(e => e.space === 'famille'), ...d.bdays, ...d.busy.filter(b => !own.has(b.id)).map(b => ({ ...b, title: 'Occupé' })), ...(st.priv ? mine : [])];
}
export const titleOf = (d, o) => o.k === 'bday' ? `Anniversaire ${de(o.name)}${o.year && +o.date.slice(0, 4) > o.year ? ` (${+o.date.slice(0, 4) - o.year} ans)` : ''}` : o.slot && (o.slot.person || o.slot.label) ? `${o.title} : ${o.slot.person ? d.nick(o.slot.person) : o.slot.label}` : o.title;
const timeOf = (o, day) => {
  if (o.allDay) return 'Journée';
  const before = day != null && o.s < day * P.DAY, end = o.stop ? P.hhmm(o.e) : '';
  return before ? `jusqu’à ${end}` : end ? `${P.hhmm(o.s)} – ${end}` : P.hhmm(o.s);
};
const face = (d, id, size = 42) => h('span', { title: d.nick(id) }, disc(d.look(id), size), h('span', { class: 'sr' }, d.nick(id)));
// Personnes qui donnent sa couleur à l'événement : les participants, ou à défaut le responsable
export const shown = o => { const p = [...new Set([...(o.people || []), o.slot?.person, o.who].filter(Boolean))]; return p.length ? p : o.lead && o.lead !== '?' ? [o.lead] : []; };
// « Moi » : se charger d'un événement sans responsable. Pour une série, cette date seulement.
export const takeable = (ctx, o) => o.lead === '?' && o.k !== 'busy' && V.mayEdit(ctx.session, o.ev);
export async function take(ctx, o, scope) {
  const ev = o.ev, lead = ctx.session.id;
  try { await store(ctx, ev.rep ? { ...ev, ex: { ...ev.ex, [o.key]: { ...ev.ex?.[o.key], lead } } } : { ...ev, lead }); toast(ev.rep ? 'Tu t’en charges, pour cette date.' : 'Tu t’en charges.'); } catch (x) { toast(x.message); }
  await calendar(ctx, scope);
}
export const addButton = fn => h('button', { type: 'button', class: 'add', 'aria-label': 'Ajouter un événement', onclick: fn }, '+');
export const conflicts = (d, o, all) => all.flatMap(x => P.clash(o, x).map(p => ({ who: d.nick(p), title: titleOf(d, x), x })));

function card(ctx, d, o, all, day, scope) {
  const hit = conflicts(d, o, all), c = o.k === 'busy' ? null : d.cat(o.cat), who = shown(o);
  const sub = [o.space === 'prive' && 'Privé', c && c.ref !== 'autre' && c.name !== o.title && c.name, o.place].filter(Boolean).join(', ');
  return paint(h('div', { class: 'ev pc' }, h('button', { type: 'button', class: 'open', onclick: () => detail(ctx, d, o, scope) },
    h('span', { class: 'when' }, timeOf(o, day)), h('strong', null, titleOf(d, o)), sub && h('small', null, sub),
    o.lead && o.lead !== '?' && !(who.length === 1 && who[0] === o.lead) && h('small', null, `Responsable : ${d.nick(o.lead)}`),
    o.lead === '?' && h('small', { class: 'alert' }, 'Qui s’en charge ?'),
    hit.length > 0 && h('small', { class: 'alert' }, `${hit[0].who} : en même temps que ${hit[0].title}`)),
    takeable(ctx, o) && btn('Moi', () => take(ctx, o, scope), 'me'), h('span', { class: 'faces' }, who.map(p => face(d, p)))), who.map(d.look));
}
export const holOf = (d, n) => [P.publicHoliday(n) && `${P.publicHoliday(n)} (férié)`, ...d.hols.filter(x => n >= P.dn(x.from) && n <= P.dn(x.to)).map(x => x.name)].filter(Boolean).join(', ');

export async function calendar(ctx, scope) {
  if (scope === 'accueil') return ctx.home();
  const switcher = scope === 'prive' ? ctx.switcher('planning') : null;
  const d = await load(ctx), old = await ctx.oldNotes(scope);
  if (!ctx.alive()) return;
  st.day ??= today();
  const redraw = () => calendar(ctx, scope), go = (view, day) => { st.view = view; st.day = day; return redraw(); };
  const D = st.day, first = P.dn(P.ds(D).slice(0, 8) + '01');
  const [a, b] = st.view === 'jour' ? [D, D] : st.view === 'semaine' ? [P.monday(D), P.monday(D) + 6] : [P.monday(first), P.monday(first) + 41];
  const src = visible(ctx, d, scope), all = P.expand(src, a, b, d.hols);
  const keep = o => !st.person || !P.involved(o).length || P.involved(o).includes(st.person);
  const occ = scope === 'prive' ? all : all.filter(keep), on = n => occ.filter(o => P.touches(o, n));
  const jump = dir => {
    if (st.view === 'jour') return go('jour', D + dir);
    if (st.view === 'semaine') return go('semaine', D + 7 * dir);
    const x = new Date(first * 864e5); x.setUTCMonth(x.getUTCMonth() + dir); return go('mois', x / 864e5);
  };
  const label = st.view === 'jour' ? cap(long(D)) : st.view === 'semaine' ? `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}` : cap(fmt(first, { month: 'long', year: 'numeric' }));
  const list = n => { const l = on(n); return l.map(o => card(ctx, d, o, all, n, scope)); };
  const hol = n => { const t = holOf(d, n); return t && h('p', { class: 'hol' }, t); };

  let body;
  if (st.view === 'jour') {
    const l = list(D), soon = scope === 'famille' && P.expand(src, today(), today() + 7, d.hols).filter(o => o.lead === '?' && keep(o));
    body = h('div', { class: 'day' }, hol(D), l.length ? l : h('p', { class: 'empty' }, 'Rien de prévu.'),
      soon?.length > 0 && D === today() && h('section', { class: 'todo' }, h('h2', null, 'À prendre en charge dans les 7 jours'),
        h('ul', { class: 'list' }, soon.map(o => h('li', null, h('span', null, `${cap(short(o.date))} : ${titleOf(d, o)}`), btn('Voir', () => detail(ctx, d, o, scope)))))));
  } else if (st.view === 'semaine') {
    body = h('div', { class: 'week' }, [0, 1, 2, 3, 4, 5, 6].map(i => { const n = a + i, l = list(n);
      return h('div', { class: `wday${n === today() ? ' now' : ''}` }, h('h2', null, btn(cap(fmt(n, { weekday: 'long', day: 'numeric' })), () => go('jour', n), 'link')), hol(n), l.length ? l : h('p', { class: 'hint' }, 'Rien')); }));
  } else {
    body = h('div', { class: 'month' }, [...LETTERS].map((x, i) => h('span', { class: 'head' }, h('span', { 'aria-hidden': 'true' }, x), h('span', { class: 'sr' }, DAYS[i]))),
      Array.from({ length: 42 }, (_, i) => a + i).map(n => { const l = on(n);
        return h('button', { type: 'button', class: `cell${n === today() ? ' now' : ''}${P.ds(n).slice(0, 7) !== P.ds(first).slice(0, 7) ? ' out' : ''}${holOf(d, n) ? ' free' : ''}`,
          'aria-label': `${long(n)}, ${l.length} événement${l.length > 1 ? 's' : ''}${holOf(d, n) ? ', ' + holOf(d, n) : ''}`, onclick: () => go('jour', n) },
          h('span', { class: 'num' }, String(+P.ds(n).slice(8))), l.slice(0, 3).map(o => paint(h('span', { class: 'pill' }, h('span', null, titleOf(d, o))), shown(o).slice(0, 1).map(d.look))), l.length > 3 && h('span', { class: 'more' }, `+${l.length - 3}`)); }));
  }
  const seg = (v, text) => h('button', { type: 'button', 'aria-pressed': String(st.view === v), onclick: () => go(v, D) }, text);
  const due = dueNow(ctx, d, src);
  // Bande de la semaine, avec une pastille par personne occupée
  let strip = null;
  if (st.view === 'jour') {
    const m = P.monday(D), wk = P.expand(src, m, m + 6, d.hols);
    strip = h('div', { class: 'strip' }, [0, 1, 2, 3, 4, 5, 6].map(i => { const n = m + i, ids = [...new Set(wk.filter(o => P.touches(o, n)).flatMap(shown))].slice(0, 4);
      return h('button', { type: 'button', class: n === today() ? 'now' : '', 'aria-current': n === D ? 'date' : null, 'aria-label': long(n), onclick: () => go('jour', n) },
        h('span', null, DAYS[i].slice(0, 3)), h('strong', null, String(+P.ds(n).slice(8))), h('span', { class: 'dots' }, ids.map(id => { const s = h('i'); s.style.background = tint(d.look(id)); return s; }))); }));
  }
  const who = m => { const on = st.person === m.id, b = h('button', { type: 'button', class: 'who', 'aria-pressed': String(on), 'aria-label': `Voir seulement ${m.nick}`, onclick: () => { st.person = on ? '' : m.id; redraw(); } }, disc(m.look, 36)); b.style.background = tint(m.look); return b; };
  ctx.shell(scope, h('h1', null, scope === 'famille' ? 'Planning' : 'Mon espace privé'), h('div', { class: 'wide' }, switcher,
    due.map(o => h('p', { class: 'notice' }, `Rappel : ${titleOf(d, o)}, ${short(o.date)}${o.allDay ? '' : ` à ${P.hhmm(o.s)}`}`)),
    d.damaged > 0 && h('p', { class: 'error', id: 'damaged' }, `${d.damaged} élément${d.damaged > 1 ? 's' : ''} abîmé${d.damaged > 1 ? 's' : ''} ou modifié${d.damaged > 1 ? 's' : ''} : ouverture refusée.`),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Vue' }, seg('jour', 'Jour'), seg('semaine', 'Semaine'), seg('mois', 'Mois')), strip,
    h('div', { class: 'row move' }, h('button', { type: 'button', 'aria-label': 'Précédent', onclick: () => jump(-1) }, '‹'), h('strong', { id: 'period' }, label),
      h('button', { type: 'button', 'aria-label': 'Suivant', onclick: () => jump(1) }, '›')),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtres' }, scope === 'famille' && d.members.map(who),
      scope === 'famille' && h('button', { type: 'button', class: 'chip', 'aria-pressed': String(st.priv), onclick: () => { st.priv = !st.priv; redraw(); } }, 'Mon privé'),
      (today() < a || today() > b || (st.view === 'jour' && D !== today())) && btn('Aujourd’hui', () => go(st.view, today()), 'chip')),
    body, scope === 'prive' && h('p', { class: 'hint' }, 'Personne d’autre que toi n’y a accès. ', btn('Mes catégories', () => categories(ctx, 'prive', redraw), 'link')), old),
    addButton(() => edit(ctx, d, scope, null)));
}

// ---------- Rappels, seulement quand l'app est ouverte
const seen = new Set();
export function dueNow(ctx, d, src) {
  const now = P.wallNow(), t = today(), me = ctx.session.id;
  return P.expand(src, t, t + 7, d.hols).filter(o => o.remind && now >= o.s - o.remind && now < o.s && (!P.involved(o).length || P.involved(o).includes(me)));
}
export async function tick(ctx) {
  if (!ctx.session.spaces.famille && !ctx.session.spaces.prive) return;
  const d = await load(ctx);
  if (!ctx.alive()) return;
  for (const o of dueNow(ctx, d, [...d.events, ...d.bdays])) {
    const k = `${o.id}|${o.key}`;
    if (!seen.has(k)) { seen.add(k); toast(`Rappel : ${titleOf(d, o)}${o.allDay ? '' : ` à ${P.hhmm(o.s)}`}`); }
  }
}

// ---------- Enregistrement : l'événement privé et son « Occupé » changent ensemble, ou pas du tout
function strip({ id, space, ...data }) { return data; }
async function store(ctx, ev, share = !!ev.busyId) {
  const puts = [], dels = [];
  if (ev.space === 'prive') {
    if (share) { ev = { ...ev, busyId: ev.busyId || V.newId() }; puts.push({ id: ev.busyId, space: 'famille', data: P.busyOf(ev, ctx.session.id) }); }
    else if (ev.busyId) { dels.push(ev.busyId); ev = { ...ev, busyId: undefined }; }
  }
  puts.push({ id: ev.id, space: ev.space, data: strip(ev) });
  await V.saveItems(ctx.session, { puts, dels });
}
const erase = (ctx, ev) => V.saveItems(ctx.session, { dels: [ev.id, ...(ev.busyId ? [ev.busyId] : [])] });

function repText(ev) {
  const r = ev.rep; if (!r) return null;
  const t = r.type === 'cycle' ? `Cycle de ${r.slots.length} jours` : r.type === 'week' ? `${r.every === 2 ? 'Une semaine sur deux' : 'Chaque semaine'} : ${r.days.map(x => DAYS[x]).join(', ')}`
    : { day: 'Chaque jour', month: 'Chaque mois', year: 'Chaque année' }[r.type];
  return t + (r.until ? `, jusqu’au ${short(r.until)}` : '') + (r.pause ? ', sauf congés et jours fériés' : '');
}
export function detail(ctx, d, o, scope) {
  if (o.k === 'bday') return V.mayEdit(ctx.session, { ...o.born }) ? editBday(ctx, o.born, () => calendar(ctx, scope)) : toast('Seul un parent ou l’auteur peut modifier cet anniversaire.');
  const ev = o.ev, busy = o.k === 'busy', can = !busy && V.mayEdit(ctx.session, ev), home = () => calendar(ctx, scope);
  const act = (label, fn, cls) => btn(label, async () => { try { await fn(); } catch (x) { toast(x.message); } }, cls);
  const line = (k, v) => v && h('div', null, h('dt', null, k), h('dd', null, v));
  const ex = Object.entries(ev.ex || {}).sort(), other = ex.filter(([, x]) => Object.keys(x).some(k => k !== 'slot')), swaps = ex.filter(([, x]) => x.slot !== undefined);
  const save = async (next, msg) => { await store(ctx, next); toast(msg); await home(); };
  const swap = h('input', { id: 'swap', type: 'date' });
  ctx.shell(scope, back(home), h('h1', null, titleOf(d, o)),
    h('dl', null, line('Quand', o.allDay ? short(o.date) + (o.end !== o.date ? ` au ${short(o.end)}` : '') : `${short(o.date)}, ${timeOf(o)}${o.stop && o.stop <= o.start ? ' (le lendemain)' : ''}`),
      line('Répétition', repText(ev)), !busy && line('Catégorie', d.cat(o.cat).name),
      line('Pour', ev.space === 'prive' ? 'Moi (privé)' : P.involved({ ...o, lead: null }).map(d.nick).join(', ') || 'Toute la famille'),
      line('Responsable', o.lead === '?' ? 'Qui s’en charge ?' : o.lead && d.nick(o.lead)), line('Lieu', o.place), line('Note', o.note),
      ev.space === 'prive' && line('Famille', ev.busyId ? 'Voit seulement « Occupé »' : 'Ne voit rien'),
      ev.space === 'famille' && !busy && line('Ajouté par', d.nick(ev.by))),
    busy && h('p', { class: 'hint' }, 'Seuls les horaires sont partagés. Le contenu reste dans l’espace privé de cette personne.'),
    !busy && !can && h('p', { class: 'hint' }, 'Seul un parent ou l’auteur peut modifier cet événement.'),
    !busy && act('Enregistrer comme favori', async () => {
      const { title, cat, allDay, start, stop, people, lead, remind, place, note, space } = o;
      await V.saveItems(ctx.session, { puts: [{ space: 'prive', data: { k: 'fav', ev: { title, cat, allDay, start, stop, people, lead, remind, place, note, space, days: P.dn(o.end) - P.dn(o.date) } } }] }); toast('Ajouté à tes favoris.');
    }, 'link'),
    can && h('div', { class: 'stack' },
      ev.rep && act('Modifier cette date seulement', () => edit(ctx, d, scope, o, true)),
      act(ev.rep ? 'Modifier toute la série' : 'Modifier', () => edit(ctx, d, scope, o)),
      ev.rep && act('Annuler cette date seulement', async () => {
        const next = { ...ev, ex: { ...ev.ex, [o.key]: { ...(ev.ex?.[o.key]?.slot !== undefined && { slot: ev.ex[o.key].slot }), off: true } } };
        if (!P.anyLeft(next, d.hols)) { if (confirm('C’est la dernière date : supprimer l’événement ?')) { await erase(ctx, ev); await home(); } return; }
        if (confirm(`Annuler « ${titleOf(d, o)} » du ${short(o.date)} ?`)) await save(next, 'Date annulée.');
      }),
      act(ev.rep ? 'Supprimer toute la série' : 'Supprimer', async () => { if (confirm(`Supprimer « ${ev.title} »${ev.rep ? ' et toutes ses dates' : ''} ?`)) { await erase(ctx, ev); toast('Supprimé.'); await home(); } }, 'bad')),
    can && ev.rep?.type === 'cycle' && h('section', null, h('h2', null, 'Échanger ce jour'),
      h('p', { class: 'hint' }, `Échange le ${short(o.key)} avec un autre jour. La suite du cycle ne bouge pas.`),
      form([field('swap', 'Avec le', swap)], 'Échanger', async () => {
        if (!swap.value || swap.value === o.key) fail('Choisis un autre jour.');
        if (!P.inRange(ev, P.dn(swap.value))) fail('Ce jour est en dehors du cycle.');
        await save(P.swapDays(ev, o.key, swap.value), 'Jours échangés.');
      }), swaps.length > 0 && act('Annuler tous les échanges', () => save(P.resetCycle(ev), 'Cycle d’origine rétabli.'))),
    can && other.length > 0 && h('section', null, h('h2', null, 'Dates modifiées ou annulées'), h('ul', { class: 'list' }, other.map(([k, x]) => h('li', null,
      h('span', null, `${short(k)} : ${x.off ? 'annulée' : 'modifiée'}`), act('Rétablir', () => { const n = { ...ev.ex }; if (x.slot !== undefined) n[k] = { slot: x.slot }; else delete n[k]; return save({ ...ev, ex: n }, 'Date rétablie.'); }))))));
}

// ---------- Formulaire
const PRESETS = { '7-7': 'AAAAAAABBBBBBB', '2-2-3': 'AABBAAABBAABBB', '3-2': 'AAA--', '4-2': 'AAAA--', '2-2-4': 'AABB----' };
export function edit(ctx, d, scope, o, single = false, fav = null) {
  const me = ctx.session.id, old = o?.ev, n0 = st.day ?? today(), base = single ? o : old || (fav ? { ...fav, end: P.ds(n0 + fav.days) } : {}), rep = base.rep;
  const date0 = single ? o.date : old?.date || P.ds(n0), where = old?.space || fav?.space || scope;
  const inp = (id, type, value, props) => h('input', { id, type, value: value ?? '', autocomplete: 'off', ...props });
  const $title = inp('ev-title', 'text', base.title, { maxlength: 80 }), $date = inp('ev-date', 'date', date0), $end = inp('ev-end', 'date', base.allDay ? base.end : date0);
  const $all = h('input', { id: 'ev-all', type: 'checkbox', checked: !!base.allDay }), $start = inp('ev-start', 'time', base.start ?? '18:00'), $stop = inp('ev-stop', 'time', base.start ? base.stop : '19:00');
  const canFam = !!ctx.session.spaces.famille;
  const $space = h('select', { id: 'ev-space', disabled: !!old }, canFam && opt('famille', 'Toute la famille le voit', where), opt('prive', 'Privé : moi seulement', where));
  const $share = h('input', { id: 'ev-share', type: 'checkbox', checked: !!old?.busyId });
  const $cat = h('select', { id: 'ev-cat' }), $place = inp('ev-place', 'text', base.place, { maxlength: 120 }), $note = h('textarea', { id: 'ev-note', rows: 2, maxlength: 2000 }); $note.value = base.note || '';
  const fillCats = cur => $cat.replaceChildren(...d.cats.filter(c => (!c.archived || c.ref === cur) && (c.space === 'famille' || $space.value === 'prive')).map(c => opt(c.ref, c.name, cur)));
  fillCats(base.cat || 'autre');
  const people = d.members.map(m => ({ m, box: h('input', { type: 'checkbox', id: `p-${m.id}`, checked: !!base.people?.includes(m.id) }) }));
  const $lead = h('select', { id: 'ev-lead' }, opt('', 'Pas nécessaire', base.lead), opt('?', 'À trouver', base.lead), d.members.map(m => opt(m.id, m.nick, base.lead)));
  const $remind = h('select', { id: 'ev-remind' }, REMIND.map(([v, t]) => opt(v, t, base.remind)));
  // Répétition
  const kind = !rep ? '' : rep.type === 'week' && rep.every === 2 ? 'week2' : rep.type;
  const $rep = h('select', { id: 'ev-rep' }, [['', 'Jamais'], ['day', 'Chaque jour'], ['week', 'Chaque semaine'], ['week2', 'Une semaine sur deux'], ['month', 'Chaque mois'], ['year', 'Chaque année'], ['cycle', 'Cycle libre (garde, horaires…)']].map(([v, t]) => opt(v, t, kind)));
  const wd = DAYS.map((x, i) => h('input', { type: 'checkbox', id: `wd-${i}`, checked: rep?.days ? rep.days.includes(i) : i === P.dow(P.dn(date0)) }));
  let daysTouched = !!rep?.days;
  wd.forEach(x => x.addEventListener('change', () => { daysTouched = true; }));
  const $until = inp('ev-until', 'date', rep?.until), $pause = h('input', { id: 'ev-pause', type: 'checkbox', checked: !!rep?.pause });
  let slots = (rep?.slots || Array(7).fill(null)).map(x => x ? x.person ? d.nick(x.person) : x.label : '');
  const $len = inp('cy-len', 'number', slots.length, { min: 2, max: 56 }), $rows = h('div', { class: 'cycle' }), $a = secretInput('cy-a', { maxlength: 24, list: 'nicks', autocapitalize: 'sentences' }), $b = secretInput('cy-b', { maxlength: 24, list: 'nicks', autocapitalize: 'sentences' });
  const $preset = h('select', { id: 'cy-preset' }, opt('7-7', 'Une semaine chacun'), opt('2-2-3', '2-2-3 (garde)'), opt('3-2', '3 jours, 2 de repos'), opt('4-2', '4 jours, 2 de repos'), opt('2-2-4', '2 jours, 2 nuits, 4 de repos'));
  let length = Math.max(0, P.dn($end.value) - P.dn(date0));
  $end.addEventListener('change', () => { if ($end.value && $date.value) length = Math.max(0, P.dn($end.value) - P.dn($date.value)); });
  const drawRows = () => $rows.replaceChildren(...slots.map((v, i) => { const n = $date.value ? P.dn($date.value) + i : null, id = `cy-${i}`;
    return h('div', null, h('label', { for: id }, `${i + 1}. ${n == null ? '' : fmt(n, { weekday: 'short', day: 'numeric', month: 'short' })}`),
      h('input', { id, value: v, maxlength: 24, list: 'nicks', autocomplete: 'off', placeholder: 'Rien', oninput: e => { slots[i] = e.target.value; } })); }));
  $len.addEventListener('change', () => { const n = Math.min(56, Math.max(2, Math.round(+$len.value) || 2)); $len.value = n; slots = Array.from({ length: n }, (_, i) => slots[i] ?? ''); drawRows(); });
  const check = (box, label) => h('div', { class: 'check' }, box, h('label', { for: box.id }, label));
  // Nouvelle catégorie, sans quitter le formulaire
  const $cn = inp('cat-name', 'text', '', { maxlength: 24 }), $cc = h('select', { id: 'cat-color' }, COLORS.map((x, i) => opt(i, x)));
  const catErr = h('p', { class: 'error', role: 'alert' });
  const newCat = h('div', { class: 'sub', hidden: true }, field('cat-name', 'Nom de la catégorie', $cn), field('cat-color', 'Couleur', $cc), catErr, btn('Ajouter la catégorie', async () => {
    try { const id = await addCat(ctx, d, $space.value, $cn.value, +$cc.value); const f = await load(ctx); d.cats = f.cats; d.cat = f.cat; fillCats(id); newCat.hidden = true; $cn.value = ''; catErr.textContent = ''; }
    catch (x) { catErr.textContent = x.message; }
  }));
  const only = (el, on) => { el.hidden = !on; };
  const F = { times: h('div', { class: 'duo' }, field('ev-start', 'Début', $start), field('ev-stop', 'Fin (facultative)', $stop)), end: field('ev-end', 'Dernier jour', $end),
    fam: h('div', null, h('fieldset', null, h('legend', null, 'Pour qui ? (rien de coché : toute la famille)'), h('div', { class: 'checks' }, people.map(p => check(p.box, p.m.nick)))), field('ev-lead', 'Responsable', $lead)),
    share: check($share, 'Montrer « Occupé » à la famille, sans aucun détail'),
    days: h('fieldset', null, h('legend', null, 'Quels jours ?'), h('div', { class: 'checks' }, wd.map((x, i) => check(x, DAYS[i])))),
    cycle: h('div', { class: 'sub' }, h('p', { class: 'hint' }, 'Le jour 1 est la date de l’événement. Écris une personne ou un libellé (« matin », « repos »). Laisse vide s’il n’y a rien.'),
      h('datalist', { id: 'nicks' }, d.members.map(m => h('option', { value: m.nick }))),
      field('cy-preset', 'Partir d’un modèle', $preset), h('div', { class: 'duo' }, field('cy-a', 'Premier libellé', $a), field('cy-b', 'Second libellé', $b)),
      btn('Remplir le cycle', () => { const p = PRESETS[$preset.value], A = $a.value.trim() || 'A', B = $b.value.trim() || 'B'; slots = [...p].map(x => x === 'A' ? A : x === 'B' ? B : ''); $len.value = slots.length; drawRows(); }),
      field('cy-len', 'Longueur du cycle, en jours (2 à 56)', $len), $rows),
    tail: h('div', null, field('ev-until', 'Jusqu’au (facultatif)', $until), check($pause, 'Suspendre pendant les congés et jours fériés')) };
  const sync = () => {
    const r = single ? '' : $rep.value, priv = $space.value === 'prive';
    only(F.times, !$all.checked); only(F.end, $all.checked); only(F.fam, !priv); only(F.share, priv && canFam && !single);
    only(F.days, r === 'week' || r === 'week2'); only(F.cycle, r === 'cycle'); only(F.tail, !!r);
    [...$remind.options].forEach(x => { x.hidden = x.disabled = $all.checked && x.value !== '' && x.value !== '1440'; });
    if ($remind.selectedOptions[0]?.disabled) $remind.value = '1440';
  };
  $space.addEventListener('change', () => { fillCats($cat.value); sync(); });
  $date.addEventListener('change', () => { if (!$date.value) return; $end.value = P.ds(P.dn($date.value) + length); // la durée est conservée
     if (!daysTouched) wd.forEach((x, i) => { x.checked = i === P.dow(P.dn($date.value)); }); drawRows(); });
  $all.addEventListener('change', sync); $rep.addEventListener('change', sync); drawRows(); sync();

  const toSlot = v => { const t = v.trim(); if (!t) return null; const m = d.members.find(x => x.nick.toLowerCase() === t.toLowerCase()); return m ? { person: m.id } : { label: t }; };
  function read() {
    const allDay = $all.checked, space = $space.value, title = $title.value.trim() || fail('Donne un titre.');
    if (!$date.value) fail('Choisis une date.');
    if (allDay && (!$end.value || $end.value < $date.value)) fail('Le dernier jour doit suivre le premier.');
    if (!allDay && !$start.value) fail('Indique l’heure de début.');
    if (!allDay && $stop.value === $start.value) fail('Le début et la fin sont identiques.');
    const v = { title, cat: $cat.value, date: $date.value, end: allDay ? $end.value : $date.value, allDay, start: allDay ? '' : $start.value, stop: allDay ? '' : $stop.value,
      people: space === 'prive' ? [me] : people.filter(p => p.box.checked).map(p => p.m.id), lead: space === 'prive' ? '' : $lead.value,
      remind: +$remind.value || 0, place: $place.value.trim(), note: $note.value.trim() };
    if (single) return v;
    const r = $rep.value;
    if (!r) v.rep = null;
    else {
      v.rep = { type: r === 'week2' ? 'week' : r, every: r === 'week2' ? 2 : 1, until: $until.value || null, pause: $pause.checked };
      if (v.rep.until && v.rep.until < v.date) fail('La fin de la répétition est avant le début.');
      if (v.rep.type === 'week') { v.rep.days = wd.flatMap((x, i) => x.checked ? [i] : []); if (!v.rep.days.length) fail('Choisis au moins un jour.'); }
      if (r === 'cycle') { v.rep.slots = slots.map(toSlot); if (!v.rep.slots.some(Boolean)) fail('Remplis au moins un jour du cycle.'); }
    }
    return v;
  }
  const submit = async () => {
    const v = read(); let ev;
    if (single) {
      const own = P.ds(P.dn(o.key)), diff = {}, ref = { ...old, date: own, end: old.allDay ? P.ds(P.dn(own) + P.dn(old.end) - P.dn(old.date)) : own };
      for (const [k, x] of Object.entries(v)) if (JSON.stringify(x) !== JSON.stringify(ref[k])) diff[k] = x;
      if (diff.date || diff.end) { diff.date = v.date; diff.end = v.end; }
      const prev = old.ex?.[o.key];
      const x = { ...(prev?.slot !== undefined && { slot: prev.slot }), ...diff }, ex = { ...old.ex, [o.key]: x };
      if (!Object.keys(x).length) delete ex[o.key];
      ev = { ...old, ex };
    } else {
      ev = { k: 'event', by: me, ex: {}, ...old, ...v, id: old?.id || V.newId(), space: $space.value };
      const pattern = x => JSON.stringify([x.date, x.rep?.type, x.rep?.every, x.rep?.days, x.rep?.slots]);
      if (old && Object.keys(old.ex || {}).length && pattern(old) !== pattern(ev)) {
        if (!confirm('La répétition change : les dates modifiées, annulées ou échangées seront remises à zéro. Continuer ?')) return;
        ev.ex = {};
      }
      if (!P.anyLeft(ev, d.hols)) fail('Avec ces réglages, l’événement ne tombe sur aucune date.');
    }
    const s0 = single ? P.dn(v.date) : Math.max(P.dn(v.date), today()); // série : 3 mois vérifiés à partir d'aujourd'hui
    const others = visible(ctx, d, 'famille').concat(st.priv ? [] : d.events.filter(e => e.space === 'prive')).filter(e => e.id !== ev.id && e.id !== ev.busyId);
    const mine = P.expand([ev], s0, s0 + (single ? 1 : 92), d.hols).filter(x => !single || x.key === o.key), all = P.expand(others, s0, s0 + 93, d.hols);
    const found = mine.flatMap(x => conflicts(d, x, all).map(c => `${c.who} : ${c.title}, ${short(c.x.date)} ${timeOf(c.x)}`));
    if (found.length && !confirm(`Déjà prévu au même moment :\n${[...new Set(found)].slice(0, 5).join('\n')}${found.length > 5 ? '\n…' : ''}\n\nEnregistrer quand même ?`)) return;
    await store(ctx, ev, single ? !!old.busyId : ev.space === 'prive' && canFam && $share.checked);
    st.day = P.dn(v.date); toast('Enregistré.'); await calendar(ctx, scope);
  };
  ctx.shell(scope, back(() => calendar(ctx, scope)), h('h1', null, single ? `Modifier le ${short(o.key)}` : old ? 'Modifier l’événement' : 'Nouvel événement'),
    !old && d.favs.length > 0 && h('div', { class: 'chips', role: 'group', 'aria-label': 'Mes favoris' }, d.favs.map(x => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(x.ev === fav), onclick: () => edit(ctx, d, scope, null, false, x.ev) }, x.ev.title))),
    form([field('ev-title', 'Titre', $title), !single && field('ev-space', 'Qui peut le voir ?', $space), F.share,
      field('ev-cat', 'Catégorie', $cat), btn('+ Nouvelle catégorie', () => { newCat.hidden = !newCat.hidden; }, 'link'), newCat,
      check($all, 'Journée entière'), field('ev-date', 'Date', $date), F.end, F.times, F.fam,
      !single && field('ev-rep', 'Répéter', $rep), F.days, F.cycle, F.tail,
      field('ev-remind', 'Rappel (app ouverte seulement)', $remind), field('ev-place', 'Lieu', $place), field('ev-note', 'Note', $note)], 'Enregistrer', submit));
  $title.focus();
}

// ---------- Catégories et congés
async function addCat(ctx, d, space, name, color) {
  name = name.trim() || fail('Donne un nom.');
  if (d.cats.some(c => c.name.toLowerCase() === name.toLowerCase() && (c.space === 'famille' || space === 'prive')))
    fail('Cette catégorie existe déjà.');
  const id = V.newId();
  await V.saveItems(ctx.session, { puts: [{ id, space, data: { k: 'cat', name, color } }] });
  return id;
}
export async function categories(ctx, space, done) {
  const d = await load(ctx); if (!ctx.alive()) return;
  const again = () => categories(ctx, space, done), name = h('input', { id: 'cat-name', maxlength: 24, autocomplete: 'off' }), color = h('select', { id: 'cat-color' }, COLORS.map((x, i) => opt(i, x)));
  const save = async (c, change) => { await V.saveItems(ctx.session, { puts: [{ id: c.id, space, data: { k: 'cat', cid: c.cid, name: c.name, color: c.color, archived: c.archived, ...change } }] }); await again(); };
  const list = d.cats.filter(c => c.space === space);
  ctx.shell(space === 'prive' ? 'prive' : 'gestion', back(done), h('h1', null, space === 'prive' ? 'Mes catégories privées' : 'Catégories de la famille'),
    space === 'prive' && h('p', { class: 'hint' }, 'Visibles par toi seulement, en plus de celles de la famille.'),
    h('section', null, list.length ? h('ul', { class: 'list' }, list.map(c => h('li', null, h('span', { class: `dot c${c.color}` }, c.name, c.archived && h('small', null, ' (archivée)')),
      h('span', { class: 'actions' }, btn('Renommer', async () => {
        const n = prompt('Nouveau nom', c.name)?.trim().slice(0, 24); if (!n || n === c.name) return;
        if (d.cats.some(x => x.ref !== c.ref && x.name.toLowerCase() === n.toLowerCase())) return toast('Ce nom existe déjà.');
        await save(c, { name: n });
      }), c.ref !== 'autre' && btn(c.archived ? 'Réactiver' : 'Archiver', () => save(c, { archived: !c.archived })))))) : h('p', { class: 'hint' }, 'Aucune pour l’instant.')),
    h('section', null, h('h2', null, 'Ajouter'), form([field('cat-name', 'Nom', name), field('cat-color', 'Couleur', color)], 'Ajouter', async () => { await addCat(ctx, d, space, name.value, +color.value); await again(); })));
}
export async function holidays(ctx, done) {
  const d = await load(ctx); if (!ctx.alive()) return;
  const again = () => holidays(ctx, done), name = h('input', { id: 'hol-name', maxlength: 40, autocomplete: 'off' }), from = h('input', { id: 'hol-from', type: 'date' }), to = h('input', { id: 'hol-to', type: 'date' });
  ctx.shell('gestion', back(done), h('h1', null, 'Congés'), h('p', { class: 'hint' }, 'Visibles par toute la famille. Chaque répétition peut être suspendue pendant ces périodes. Les jours fériés belges sont déjà pris en compte.'),
    h('section', null, d.hols.length ? h('ul', { class: 'list' }, d.hols.map(x => h('li', null, h('span', null, x.name, h('br'), h('small', null, `${short(x.from)} – ${short(x.to)}`)),
      btn('Supprimer', async () => { if (confirm(`Supprimer « ${x.name} » ?`)) { await V.saveItems(ctx.session, { dels: [x.id] }); await again(); } })))) : h('p', { class: 'hint' }, 'Aucune période pour l’instant.')),
    h('section', null, h('h2', null, 'Ajouter une période'), form([field('hol-name', 'Nom', name), h('div', { class: 'duo' }, field('hol-from', 'Premier jour', from), field('hol-to', 'Dernier jour', to))], 'Ajouter', async () => {
      const n = name.value.trim() || fail('Donne un nom.');
      if (!from.value || !to.value || to.value < from.value) fail('Vérifie les deux dates.');
      await V.saveItems(ctx.session, { puts: [{ space: 'famille', data: { k: 'hol', name: n, from: from.value, to: to.value } }] }); await again();
    })));
}

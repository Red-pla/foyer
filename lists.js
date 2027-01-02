// Listes partagées ou privées.
import * as F from './food.js';
import * as P from './planning.js';
import * as V from './vault.js';
import { load, today, opt } from './calendar.js';
import { meals } from './meals.js';
import { disc } from './look.js';
import { h, toast, btn, back, form, fail, field } from './ui.js';

const st = { cur: 'courses', view: 'listes' };
const KINDS = { shop: 'Courses, avec rayons', todo: 'Tâches, avec échéances', free: 'Liste simple' };
const REPS = [['', 'Jamais'], ['day', 'Chaque jour'], ['week', 'Chaque semaine'], ['week2', 'Une semaine sur deux'], ['month', 'Chaque mois']];
export const day = d => P.premier(new Date(d + 'T00:00:00Z').toLocaleDateString('fr-BE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }));
const raw = ({ id, space, ...data }) => data;
export const guard = fn => async () => { try { await fn(); } catch (x) { toast(x.message || 'Opération impossible.'); } };

export async function loadLists(ctx) {
  const d = await load(ctx), fam = !!ctx.session.spaces.famille, of = k => d.items.filter(i => i.k === k);
  const lists = [...(fam ? [{ ref: 'courses', name: 'Courses', kind: 'shop', space: 'famille' }, { ref: 'taches', name: 'Tâches', kind: 'todo', space: 'famille' }] : []),
    ...of('list').sort((a, b) => (a.space === 'prive') - (b.space === 'prive') || a.name.localeCompare(b.name)).map(l => ({ ...l, ref: l.id }))];
  return { ...d, lists, lis: of('li'), aisles: of('aisles')[0]?.list || F.AISLES, aislesId: of('aisles')[0]?.id, known: s => of('known').find(k => k.space === s) };
}
export const openItems = (d, l) => d.lis.filter(i => i.list === l.ref && i.space === l.space && !F.isDone(i, today()));
export async function checkItem(ctx, it) {
  const n = F.toggle(it, today(), ctx.session.id);
  await V.saveItems(ctx.session, { puts: [{ id: it.id, space: it.space, data: raw(n) }] });
  if (it.rep && n.lastDone) toast(`Fait. Prochaine fois : ${day(n.due)}.`);
}
// Ajoute des articles ; un article déjà présent voit sa quantité augmenter, s'il est modifiable
export async function addItems(ctx, d, l, entries) {
  const puts = [], open = openItems(d, l), known = d.known(l.space), words = { ...known?.words };
  for (const e of entries) {
    const key = F.same(e.text), twin = l.kind === 'shop' && open.find(i => F.same(i.text) === key);
    const aisle = l.kind === 'shop' ? words[key]?.aisle || F.guessAisle(e.text) : undefined;
    if (twin && V.mayEdit(ctx.session, twin)) puts.push({ id: twin.id, space: l.space, data: raw({ ...twin, qty: F.addQty(twin.qty || (/^\d+$/.test(e.qty || '') ? '1' : ''), e.qty) }) });
    else if (!twin) puts.push({ space: l.space, data: { k: 'li', list: l.ref, text: e.text, qty: e.qty || '', aisle, done: false, by: ctx.session.id, at: new Date().toISOString() } });
    else toast(`« ${twin.text} » est déjà dans la liste.`);
    if (l.kind === 'shop') words[key] = { t: e.text, aisle, n: (words[key]?.n || 0) + 1 };
  }
  if (l.kind === 'shop') {
    const keep = Object.entries(words).sort((a, b) => b[1].n - a[1].n).slice(0, 200);
    puts.push({ id: known?.id, space: l.space, data: { k: 'known', words: Object.fromEntries(keep) } });
  }
  await V.saveItems(ctx.session, { puts });
}

export function listTabs(ctx, cur) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Listes ou menus' }, [['listes', 'Listes'], ['menus', 'Menus']].map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => { st.view = v; lists(ctx); } }, t)));
}
export const openList = (ctx, ref) => { st.view = 'listes'; st.cur = ref; return lists(ctx); };
export const openMenus = ctx => { st.view = 'menus'; return lists(ctx); };

export async function lists(ctx) {
  const fam = !!ctx.session.spaces.famille;
  if (st.view === 'menus' && fam) return meals(ctx);
  let d = await loadLists(ctx);
  if (!ctx.alive()) return;
  const l = d.lists.find(x => x.ref === st.cur) || d.lists[0], again = () => lists(ctx), R = ctx.session.rights;
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Choisir une liste' });
  const create = btn('+ Liste', () => newList(ctx, again), 'chip');
  if (!l) return ctx.shell('listes', h('h1', null, 'Listes'), h('div', { class: 'wide' }, h('p', { class: 'empty' }, 'Aucune liste pour l’instant.'), create));
  const t = today(), body = h('div', { id: 'items' }), mayAdd = l.space === 'prive' || R.add, dl = h('datalist', { id: 'known' });
  const refresh = async () => { d = await loadLists(ctx); if (ctx.alive()) draw(); };
  const row = i => {
    const done = F.isDone(i, t), box = h('input', { type: 'checkbox', id: `li-${i.id}`, checked: done, disabled: !(l.space === 'prive' || R.check || i.by === ctx.session.id), onchange: guard(async () => { try { await checkItem(ctx, i); } finally { await refresh(); } }) });
    const due = !done && i.due, who = i.lead;
    return h('li', { class: done ? 'done' : '' }, box, h('label', { for: box.id }, i.text, i.qty && [' ', h('b', null, i.qty)],
      (due || i.rep) && h('small', { class: due && i.due < P.ds(t) ? 'alert' : '' }, [due && (i.due === P.ds(t) ? 'aujourd’hui' : i.due < P.ds(t) ? `en retard, ${day(i.due)}` : day(i.due)), i.rep && REPS.find(r => r[0] === i.rep)[1].toLowerCase()].filter(Boolean).join(', '))),
      who && h('span', { title: d.nick(who) }, disc(d.look(who), 32), h('span', { class: 'sr' }, d.nick(who))),
      V.mayEdit(ctx.session, i) && h('button', { type: 'button', class: 'more-btn', 'aria-label': `Modifier ${i.text}`, onclick: () => editItem(ctx, d, l, i, again) }, '⋯'));
  };
  function draw() {
    const all = d.lis.filter(i => i.list === l.ref && i.space === l.space), open = all.filter(i => !F.isDone(i, t)), done = all.filter(i => F.isDone(i, t));
    chips.replaceChildren(...d.lists.map(x => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(x.ref === l.ref), onclick: () => openList(ctx, x.ref) }, `${x.name}${x.space === 'prive' ? ' (privé)' : ''} ${openItems(d, x).length || ''}`.trim())), create);
    dl.replaceChildren(...Object.values(d.known(l.space)?.words || {}).map(w => h('option', { value: w.t })));
    const byName = (a, b) => a.text.localeCompare(b.text);
    let groups;
    if (l.kind === 'shop') groups = [...d.aisles, ...(d.aisles.some(a => a.ref === 'autre') ? [] : [{ ref: 'autre', name: 'Autre' }])].map(a => [a.name, open.filter(i => (d.aisles.some(x => x.ref === i.aisle) ? i.aisle : 'autre') === a.ref).sort(byName)]);
    else if (l.kind === 'todo') groups = [['', [...open].sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || a.at.localeCompare(b.at))]];
    else groups = [['', [...open].sort((a, b) => a.at.localeCompare(b.at))]];
    const gone = done.filter(i => i.done && V.mayEdit(ctx.session, i));
    body.replaceChildren(...groups.filter(g => g[1].length).map(([n, xs]) => h('section', null, n && h('h2', null, n), h('ul', { class: 'checks-list' }, xs.map(row)))),
      ...(open.length ? [] : [h('p', { class: 'empty' }, done.length ? 'Tout est coché.' : 'La liste est vide.')]),
      ...(done.length ? [h('section', { class: 'quiet' }, h('h2', null, `${l.kind === 'shop' ? 'Dans le panier' : 'Fait'} (${done.length})`), h('ul', { class: 'checks-list' }, done.map(row)),
        gone.length > 0 && btn(l.kind === 'shop' ? 'Vider le panier' : 'Effacer ce qui est fait', guard(async () => { if (confirm(`Supprimer ${gone.length} élément${gone.length > 1 ? 's' : ''} coché${gone.length > 1 ? 's' : ''} ?`)) { await V.saveItems(ctx.session, { dels: gone.map(i => i.id) }); await refresh(); } })))] : []));
  }
  const input = h('input', { id: 'li-new', maxlength: 80, autocomplete: 'off', list: l.kind === 'shop' ? 'known' : null, enterkeyhint: 'done', placeholder: l.kind === 'shop' ? '2 citrons' : l.kind === 'todo' ? 'Sortir les poubelles' : '' });
  const add = h('form', { class: 'quick', novalidate: true, onsubmit: async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return;
    input.value = '';
    try { await addItems(ctx, d, l, [l.kind === 'shop' ? F.splitQty(text) : { text }]); } catch (x) { input.value = text; toast(x.message); }
    await refresh();
  } }, h('label', { for: 'li-new', class: 'sr' }, 'Ajouter à la liste'), input, h('button', { class: 'primary' }, 'Ajouter'));
  draw();
  const own = d.lis.filter(i => i.list === l.ref && i.space === l.space), mayDrop = l.id && V.mayEdit(ctx.session, l) && own.every(i => V.mayEdit(ctx.session, i));
  ctx.shell('listes', h('h1', null, 'Listes'), h('div', { class: 'wide lists' }, fam && listTabs(ctx, 'listes'), chips,
    l.space === 'prive' && h('p', { class: 'hint' }, 'Liste privée : personne d’autre que toi n’y a accès.'),
    mayAdd ? add : h('p', { class: 'hint' }, 'Un parent ne t’a pas donné le droit d’ajouter ici.'), dl, body,
    h('div', { class: 'actions' }, l.kind === 'shop' && ctx.session.spaces.budget && btn('Rayons', () => aisles(ctx, d, again)),
      mayDrop && btn('Supprimer la liste', guard(async () => { if (confirm(`Supprimer « ${l.name} » et son contenu ?`)) { await V.saveItems(ctx.session, { dels: [l.id, ...own.map(i => i.id)] }); st.cur = 'courses'; await again(); } }), 'bad'))));
}

function newList(ctx, done) {
  const fam = ctx.session.spaces.famille && ctx.session.rights.list;
  const n = h('input', { id: 'list-name', maxlength: 30, autocomplete: 'off' }), s = h('select', { id: 'list-space' }, fam && opt('famille', 'Toute la famille'), opt('prive', 'Privée : moi seulement')), k = h('select', { id: 'list-kind' }, Object.entries(KINDS).map(([v, t]) => opt(v, t, 'free')));
  ctx.shell('listes', back(done), h('h1', null, 'Nouvelle liste'), form([field('list-name', 'Nom', n), field('list-space', 'Qui peut la voir ?', s, 'Une idée cadeau ? Choisis une liste privée.'), field('list-kind', 'Type', k)], 'Créer', async () => {
    const id = V.newId();
    await V.saveItems(ctx.session, { puts: [{ id, space: s.value, data: { k: 'list', name: n.value.trim() || fail('Donne un nom.'), kind: k.value, by: ctx.session.id } }] });
    st.cur = id; await done();
  }));
}
function editItem(ctx, d, l, i, done) {
  const t = h('input', { id: 'it-text', maxlength: 80, autocomplete: 'off', value: i.text }), q = h('input', { id: 'it-qty', maxlength: 20, autocomplete: 'off', value: i.qty || '' });
  const a = h('select', { id: 'it-aisle' }, d.aisles.map(x => opt(x.ref, x.name, i.aisle))), lead = h('select', { id: 'it-lead' }, opt('', 'Personne en particulier', i.lead), d.members.map(m => opt(m.id, m.nick, i.lead)));
  const due = h('input', { id: 'it-due', type: 'date', value: i.due || '' }), rep = h('select', { id: 'it-rep' }, REPS.map(([v, x]) => opt(v, x, i.rep)));
  ctx.shell('listes', back(done), h('h1', null, 'Modifier'), form([field('it-text', 'Texte', t), l.kind === 'shop' && [field('it-qty', 'Quantité', q), field('it-aisle', 'Rayon', a)],
    l.kind === 'todo' && [l.space === 'famille' && field('it-lead', 'Responsable', lead), field('it-due', 'Échéance', due), field('it-rep', 'Répéter', rep)]], 'Enregistrer', async () => {
    const n = { ...i, text: t.value.trim() || fail('Écris quelque chose.') };
    if (l.kind === 'shop') Object.assign(n, { qty: q.value.trim(), aisle: a.value });
    if (l.kind === 'todo') {
      if (rep.value && !due.value) fail('Choisis une première échéance pour répéter la tâche.');
      Object.assign(n, { lead: lead.value, due: due.value || null, rep: rep.value || null, anchor: due.value === i.due && i.anchor ? i.anchor : due.value || null, ...(rep.value ? { done: false } : { lastDone: null }) });
    }
    const puts = [{ id: i.id, space: i.space, data: raw(n) }], k = d.known(l.space), key = F.same(n.text);
    if (l.kind === 'shop' && a.value !== i.aisle) puts.push({ id: k?.id, space: l.space, data: { k: 'known', words: { ...k?.words, [key]: { t: n.text, n: k?.words[key]?.n || 1, aisle: a.value } } } });
    await V.saveItems(ctx.session, { puts }); await done();
  }), btn('Supprimer', guard(async () => { await V.saveItems(ctx.session, { dels: [i.id] }); await done(); }), 'bad'));
}
function aisles(ctx, d, done) {
  let list = d.aisles.map(a => ({ ...a }));
  const box = h('ul', { class: 'list' });
  const draw = () => box.replaceChildren(...list.map((a, i) => h('li', null, h('input', { value: a.name, maxlength: 30, 'aria-label': `Rayon ${i + 1}`, oninput: e => { a.name = e.target.value; } }),
    h('span', { class: 'actions' }, h('button', { type: 'button', 'aria-label': `Monter ${a.name}`, disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); } }, '↑'),
      a.ref !== 'autre' && h('button', { type: 'button', 'aria-label': `Retirer ${a.name}`, onclick: () => { list.splice(i, 1); draw(); } }, '×')))));
  draw();
  ctx.shell('listes', back(done), h('h1', null, 'Rayons'), h('p', { class: 'hint' }, 'Mets-les dans l’ordre de ton magasin. Les articles d’un rayon retiré passent dans « Autre ».'),
    form([h('section', null, box, btn('+ Rayon', () => { list.push({ ref: V.newId(), name: '' }); draw(); }))], 'Enregistrer', async () => {
      if (list.some(a => !a.name.trim())) fail('Chaque rayon a besoin d’un nom.');
      await V.saveItems(ctx.session, { puts: [{ id: d.aislesId, space: 'famille', data: { k: 'aisles', list: list.map(a => ({ ref: a.ref, name: a.name.trim() })) } }] }); await done();
    }));
}

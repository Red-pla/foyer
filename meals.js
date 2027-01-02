// Menus de la semaine et carnet de plats.
import * as F from './food.js';
import * as P from './planning.js';
import * as V from './vault.js';
import { cap, long, today, opt } from './calendar.js';
import { loadLists, listTabs, addItems, openItems, openList, guard } from './lists.js';
import { disc } from './look.js';
import { h, toast, btn, back, form, fail, field } from './ui.js';

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const st = { mon: null };
export const food = items => ({ meals: items.filter(i => i.k === 'meal'), dishes: items.filter(i => i.k === 'dish').sort((a, b) => a.name.localeCompare(b.name)), reps: items.filter(i => i.k === 'mrep') });
const data = ({ id, space, ...x }) => x;
const dayShort = n => P.premier(new Date(n * 864e5).toLocaleDateString('fr-BE', { timeZone: 'UTC', day: 'numeric', month: 'short' }));

export async function meals(ctx) {
  const d = await loadLists(ctx), f = food(d.items), R = ctx.session.rights;
  if (!ctx.alive()) return;
  const mon = st.mon ??= P.monday(today()), again = () => meals(ctx), go = n => { st.mon = n; return meals(ctx); };
  const label = F.SLOTS.reduce((o, [k, t]) => ({ ...o, [k]: t }), {});
  const cell = (n, slot) => {
    const m = F.mealAt(f, n, slot), props = f.meals.filter(x => x.status === 'prop' && x.date === P.ds(n) && x.slot === slot), name = m && F.dishName(m, f.dishes);
    return h('li', null, h('button', { type: 'button', class: 'meal', disabled: !(R.menus || R.propose), 'aria-label': `${label[slot]}, ${long(n)} : ${name || 'vide'}`, onclick: () => editMeal(ctx, d, f, n, slot, again) },
      h('small', null, slot === 'matin' ? 'Petit déj.' : label[slot]), h('strong', { class: name ? '' : 'void' }, name || '+')),
      props.map(x => h('div', { class: 'prop' }, disc(d.look(x.by), 32), h('span', null, F.dishName(x, f.dishes), h('small', null, `proposé par ${d.nick(x.by)}`)),
        R.menus ? h('span', { class: 'actions' }, btn('Accepter', guard(async () => {
          const old = f.meals.filter(o => o.status === 'ok' && o.date === x.date && o.slot === slot);
          await V.saveItems(ctx.session, { puts: [{ id: x.id, space: 'famille', data: { ...data(x), status: 'ok' } }], dels: old.map(o => o.id) }); await again();
        })), btn('Refuser', guard(async () => { await V.saveItems(ctx.session, { dels: [x.id] }); await again(); })))
          : x.by === ctx.session.id && btn('Retirer', guard(async () => { await V.saveItems(ctx.session, { dels: [x.id] }); await again(); }))))); 
  };
  const copy = guard(async () => {
    const taken = new Set(f.meals.filter(m => m.status === 'ok').map(m => `${m.date}|${m.slot}`));
    const puts = f.meals.filter(m => m.status === 'ok' && m.text && P.dn(m.date) >= mon - 7 && P.dn(m.date) < mon).map(m => ({ ...data(m), date: P.ds(P.dn(m.date) + 7), by: ctx.session.id })).filter(m => !taken.has(`${m.date}|${m.slot}`));
    if (!puts.length) return toast('Rien à copier de la semaine précédente.');
    await V.saveItems(ctx.session, { puts: puts.map(x => ({ space: 'famille', data: x })) }); toast(`${puts.length} repas copié${puts.length > 1 ? 's' : ''}.`); await again();
  });
  const past = today() > mon && today() <= mon + 6 ? today() - mon : 0; // la semaine en cours commence à aujourd'hui
  const dayCard = n => h('section', { class: n === today() ? 'now' : '' }, h('h2', null, cap(long(n))), h('ul', null, F.SLOTS.map(([s]) => cell(n, s))));
  ctx.shell('listes', h('h1', null, 'Menus'), h('div', { class: 'wide lists' }, listTabs(ctx, 'menus'),
    h('div', { class: 'row move' }, h('button', { type: 'button', 'aria-label': 'Semaine précédente', onclick: () => go(mon - 7) }, '‹'), h('strong', { id: 'menu-week' }, `${dayShort(mon)} – ${dayShort(mon + 6)}`), h('button', { type: 'button', 'aria-label': 'Semaine suivante', onclick: () => go(mon + 7) }, '›')),
    R.add && h('div', { class: 'actions' }, btn('Ajouter aux courses', () => toShop(ctx, d, f, mon, again), 'primary')),
    past > 0 && h('details', null, h('summary', null, 'Jours passés'), h('div', { class: 'menu' }, Array.from({ length: past }, (_, i) => dayCard(mon + i)))),
    h('div', { class: 'menu' }, Array.from({ length: 7 - past }, (_, i) => dayCard(mon + past + i))),
    R.menus && h('div', { class: 'actions after' }, btn('Copier la semaine précédente', copy), btn('Carnet de plats', () => dishes(ctx, again)), btn('Repas habituels', () => usual(ctx, again)))));
}
const plate = (f, value = '') => [h('input', { id: 'meal', maxlength: 60, autocomplete: 'off', list: 'dishes', value }), h('datalist', { id: 'dishes' }, f.dishes.map(x => h('option', { value: x.name })))];
const pick = (f, text) => { const x = f.dishes.find(x => F.same(x.name) === F.same(text)); return { text: x ? x.name : text, dish: x?.id || null }; };

function editMeal(ctx, d, f, n, slot, done) {
  const R = ctx.session.rights, date = P.ds(n), cur = F.mealAt(f, n, slot), own = f.meals.find(m => m.status === 'ok' && m.date === date && m.slot === slot), [inp, dl] = plate(f, cur && R.menus ? F.dishName(cur, f.dishes) : '');
  const put = (v, status) => V.saveItems(ctx.session, { puts: [{ id: status === 'ok' ? own?.id : undefined, space: 'famille', data: { k: 'meal', by: ctx.session.id, ...(status === 'ok' && own ? data(own) : {}), date, slot, status, ...v } }] });
  ctx.shell('listes', back(done), h('h1', null, `${F.SLOTS.find(s => s[0] === slot)[1]}, ${long(n)}`),
    cur?.usual && h('p', { class: 'hint' }, 'Repas habituel. Un changement ici ne vaut que pour ce jour.'),
    form([field('meal', R.menus ? 'Plat' : 'Quel plat proposes-tu ?', inp, R.menus ? 'Un plat du carnet apporte ses ingrédients à la liste de courses.' : 'Un parent pourra l’accepter ou le refuser.'), dl], R.menus ? 'Enregistrer' : 'Proposer', async () => {
      await put(pick(f, inp.value.trim() || fail('Écris un plat.')), R.menus ? 'ok' : 'prop'); if (!R.menus) toast('Proposition envoyée.'); await done();
    }),
    R.menus && cur && btn(cur.usual || f.reps.some(r => r.slot === slot && r.days.includes(P.dow(n)) && r.from <= date) ? 'Rien ce jour-là' : 'Vider la case', guard(async () => {
      const usualToo = f.reps.some(r => r.slot === slot && r.days.includes(P.dow(n)) && r.from <= date);
      if (usualToo) await put({ text: '', dish: null }, 'ok'); else await V.saveItems(ctx.session, { dels: [own.id] });
      await done();
    })),
    R.menus && own && f.reps.some(r => r.slot === slot && r.days.includes(P.dow(n)) && r.from <= date) && btn('Revenir au repas habituel', guard(async () => { await V.saveItems(ctx.session, { dels: [own.id] }); await done(); })));
  inp.focus();
}
function toShop(ctx, d, f, mon, done) {
  const from = Math.max(mon, today()), l = d.lists.find(x => x.ref === 'courses'), have = new Set(openItems(d, l).map(i => F.same(i.text)));
  const rows = (from > mon + 6 ? [] : F.ingredients(f, from, mon + 6)).map((x, i) => ({ x, had: have.has(F.same(x.t)), box: h('input', { type: 'checkbox', id: `ing-${i}`, checked: !have.has(F.same(x.t)) }) }));
  ctx.shell('listes', back(done), h('h1', null, 'Ajouter aux courses'), rows.length ? [h('p', null, `Ingrédients ${from > mon ? 'à partir d’aujourd’hui' : 'de la semaine'}. Décoche ce que tu as déjà.`),
    form([h('section', null, h('ul', { class: 'checks-list' }, rows.map(r => h('li', null, r.box, h('label', { for: r.box.id }, r.x.t, r.x.q && [' ', h('b', null, r.x.q)], r.had && h('small', null, 'déjà dans la liste'))))))], 'Ajouter', async () => {
      const on = rows.filter(r => r.box.checked); if (!on.length) fail('Rien n’est coché.');
      await addItems(ctx, d, l, on.map(r => ({ text: r.x.t, qty: r.x.q }))); toast(`${on.length} article${on.length > 1 ? 's' : ''} ajouté${on.length > 1 ? 's' : ''}.`); await openList(ctx, 'courses');
    })] : h('p', { class: 'empty' }, 'Aucun ingrédient à ajouter. Il faut des plats du carnet, avec leurs ingrédients, dans les jours à venir.'));
}
async function dishes(ctx, done) {
  const d = await loadLists(ctx), f = food(d.items), again = () => dishes(ctx, done);
  if (!ctx.alive()) return;
  ctx.shell('listes', back(done), h('h1', null, 'Carnet de plats'), btn('+ Plat', () => editDish(ctx, f, null, again), 'primary'),
    f.dishes.length ? h('ul', null, f.dishes.map(x => h('li', null, h('button', { type: 'button', class: 'ev c1', onclick: () => editDish(ctx, f, x, again) }, h('span', { class: 'what' }, h('strong', null, x.name), h('small', null, x.ings.map(i => i.t).join(', ') || 'Sans ingrédient')))))) : h('p', { class: 'empty' }, 'Aucun plat pour l’instant.'));
}
function editDish(ctx, f, x, done) {
  const n = h('input', { id: 'dish-name', maxlength: 60, autocomplete: 'off', value: x?.name || '' }), t = h('textarea', { id: 'dish-ings', rows: 8, maxlength: 2000, placeholder: '400 g pâtes\n2 courgettes' });
  t.value = (x?.ings || []).map(i => `${i.q ? `${i.q} ` : ''}${i.t}`).join('\n');
  ctx.shell('listes', back(done), h('h1', null, x ? 'Modifier le plat' : 'Nouveau plat'), form([field('dish-name', 'Nom', n), field('dish-ings', 'Ingrédients, un par ligne', t, 'Mets la quantité devant : « 400 g pâtes », « 2 courgettes ».')], 'Enregistrer', async () => {
    const name = n.value.trim() || fail('Donne un nom.');
    if (f.dishes.some(y => y.id !== x?.id && F.same(y.name) === F.same(name))) fail('Ce plat existe déjà.');
    const ings = t.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 40).map(s => { const q = F.splitQty(s.slice(0, 80)); return { t: q.text, q: q.qty }; });
    await V.saveItems(ctx.session, { puts: [{ id: x?.id, space: 'famille', data: { k: 'dish', by: ctx.session.id, ...(x ? data(x) : {}), name, ings } }] }); await done();
  }), x && btn('Supprimer', guard(async () => { if (confirm(`Supprimer « ${x.name} » du carnet ? Les menus gardent son nom.`)) { await V.saveItems(ctx.session, { dels: [x.id] }); await done(); } }), 'bad'));
}
async function usual(ctx, done) {
  const d = await loadLists(ctx), f = food(d.items), again = () => usual(ctx, done);
  if (!ctx.alive()) return;
  const [inp, dl] = plate(f), s = h('select', { id: 'us-slot' }, F.SLOTS.map(([v, t]) => opt(v, t))), wd = DAYS.map((x, i) => h('input', { type: 'checkbox', id: `us-${i}`, checked: i < 5 }));
  ctx.shell('listes', back(done), h('h1', null, 'Repas habituels'), h('p', { class: 'hint' }, 'Ils remplissent les cases vides. Tu peux toujours changer un seul jour dans le menu.'),
    h('section', null, f.reps.length ? h('ul', { class: 'list' }, f.reps.map(r => h('li', null, h('span', null, F.dishName(r, f.dishes), h('small', null, `${F.SLOTS.find(x => x[0] === r.slot)[1]} : ${r.days.map(i => DAYS[i].slice(0, 3)).join(', ')}`)),
      btn('Supprimer', guard(async () => { await V.saveItems(ctx.session, { dels: [r.id] }); await again(); }))))) : h('p', { class: 'hint' }, 'Aucun pour l’instant.')),
    h('section', null, h('h2', null, 'Ajouter'), form([field('meal', 'Plat', inp), dl, field('us-slot', 'Repas', s), h('fieldset', null, h('legend', null, 'Quels jours ?'), h('div', { class: 'checks' }, wd.map((x, i) => h('div', { class: 'check' }, x, h('label', { for: x.id }, DAYS[i])))))], 'Ajouter', async () => {
      const days = wd.flatMap((x, i) => x.checked ? [i] : []), v = pick(f, inp.value.trim() || fail('Écris un plat.')); if (!days.length) fail('Choisis au moins un jour.');
      await V.saveItems(ctx.session, { puts: [{ space: 'famille', data: { k: 'mrep', by: ctx.session.id, slot: s.value, days, from: P.ds(P.monday(today())), ...v } }] }); await again();
    })));
}

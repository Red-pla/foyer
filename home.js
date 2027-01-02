// Page d'accueil : la journée, et le budget du mois pour les parents.
import * as P from './planning.js';
import * as B from './budget.js';
import { visible, titleOf, shown, takeable, take, detail, edit, holOf, addButton, dueNow, st, today, cap, long, conflicts } from './calendar.js';
import { loadLists, openItems, checkItem, openList, openMenus, guard } from './lists.js';
import { food } from './meals.js';
import { nextMeal, dishName } from './food.js';
import { monthSummary } from './money.js';
import { h, btn } from './ui.js';
import { disc, paint } from './look.js';

let amounts = false; // montants masqués à chaque ouverture
const clock = s => P.hhmm(s);

export async function home(ctx) {
  const d = await loadLists(ctx), open = !!ctx.session.spaces.famille, t = today(), now = P.wallNow();
  const b = ctx.session.spaces.budget ? await monthSummary(ctx) : null;
  if (!ctx.alive()) return;
  st.day = t; st.person = '';
  const src = visible(ctx, d, open ? 'famille' : 'prive'), all = P.expand(src, t, t + 1, d.hols), day = all.filter(o => P.touches(o, t)), next = all.filter(o => P.touches(o, t + 1) && !P.touches(o, t));
  const redraw = () => home(ctx);

  const status = m => {
    const mine = day.filter(o => !o.allDay && P.involved(o).includes(m.id)), on = mine.find(o => o.s <= now && o.e > now), soon = mine.find(o => o.s > now);
    return on ? (o => o.stop ? `jusqu’à ${clock(o.e)}` : 'en cours')(on) : soon ? clock(soon.s) : 'libre';
  };
  const tiles = open && h('div', { class: 'family', role: 'group', 'aria-label': 'Famille' }, d.members.map(m => paint(h('button', { type: 'button', class: 'mate', onclick: () => { st.person = m.id; st.view = 'jour'; ctx.space('famille'); } },
    disc(m.look, 52), h('strong', null, m.nick), h('span', null, status(m))), [m.look])));

  const row = o => {
    const who = shown(o), hit = conflicts(d, o, all), people = who.map(d.nick).join(' et ');
    const sub = [o.space === 'prive' ? '' : o.k === 'bday' ? '' : people || 'Toute la famille', o.stop && !o.allDay && `jusqu’à ${clock(o.e)}`, o.lead && o.lead !== '?' && !who.includes(o.lead) && `avec ${d.nick(o.lead)}`].filter(Boolean).join(', ');
    return h('li', { class: !o.allDay && o.e <= now ? 'past' : '' }, paint(h('span', { class: 'hour' }, h('span', null, o.allDay ? 'Jour' : o.s < t * P.DAY ? '…' : clock(o.s))), who.map(d.look)),
      h('button', { type: 'button', class: 'open', onclick: () => detail(ctx, d, o, 'accueil') }, h('strong', null, titleOf(d, o)), h('small', null, [o.space === 'prive' && 'Privé', sub].filter(Boolean).join(', ')),
        o.lead === '?' && h('small', { class: 'alert' }, 'Qui s’en charge ?'), hit.length > 0 && h('small', { class: 'alert' }, `${hit[0].who} : en même temps que ${hit[0].title}`)),
      takeable(ctx, o) && btn('Moi', () => take(ctx, o, 'accueil'), 'me'));
  };
  const LIMIT = 7, left = day.filter(o => o.allDay || o.e > now), list = (left.length >= LIMIT ? left : day).slice(0, LIMIT), more = day.length - list.length;
  const hol = holOf(d, t);
  const todo = open ? P.expand(src, t + 1, t + 7, d.hols).filter(o => o.lead === '?').length : 0;

  const budget = b && h('section', { class: 'soft' }, h('div', { class: 'row' }, h('h2', null, `Budget ${/^[ao]/.test(b.name) ? 'd’' : 'de '}${b.name}`),
    btn(amounts ? 'Masquer' : 'Voir les montants', () => { amounts = !amounts; redraw(); }, 'link')),
    b.total > 0 ? [h('div', { class: 'split', 'aria-hidden': 'true' }, b.cats.map(c => { const s = h('span', { class: `c${c.color}` }); s.style.flexGrow = c.cents; return s; })),
      h('p', { class: 'hint', id: 'shares' }, b.cats.slice(0, 3).map(c => `${c.name} ${amounts ? B.euro(c.cents) : `${Math.round(c.cents * 100 / b.total)} %`}`).join(', '))] : h('p', { class: 'hint' }, 'Aucune dépense ce mois-ci.'),
    amounts && h('p', { id: 'left' }, 'Reste ', h('strong', null, B.euro(b.left)), ` sur ${B.euro(b.income)} de revenus`),
    b.todo > 0 && btn(`${b.todo} échéance${b.todo > 1 ? 's' : ''} à confirmer`, () => ctx.space('budget')));

  // Prochain repas, listes et tâches du jour
  const f = food(d.items), meal = open && nextMeal(f, now), props = ctx.session.rights.menus ? f.meals.filter(m => m.status === 'prop' && m.date >= P.ds(t)).length : 0;
  const count = ref => { const l = d.lists.find(x => x.ref === ref); return l ? openItems(d, l) : []; }, shop = count('courses').length, tasks = count('taches'), plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const cards = open && h('div', { class: 'duo pair' }, h('button', { type: 'button', class: 'yellow', onclick: () => openMenus(ctx) }, h('span', null, meal ? meal.when : 'Menus'), h('strong', null, meal ? dishName(meal.meal, f.dishes) : 'Rien de prévu'), props > 0 && h('small', null, plural(props, 'plat proposé').replace('plat proposés', 'plats proposés'))),
    h('button', { type: 'button', class: 'pink', onclick: () => openList(ctx, shop || !tasks.length ? 'courses' : 'taches') }, h('span', null, 'Listes'), h('strong', null, shop ? plural(shop, 'article') : 'Aucun article'), h('small', null, tasks.length ? plural(tasks.length, 'tâche') : 'Aucune tâche')));
  const due = tasks.filter(i => i.due && i.due <= P.ds(t)).sort((a, b) => a.due.localeCompare(b.due));
  const chores = due.length > 0 && h('section', { class: 'soft' }, h('h2', null, 'À faire aujourd’hui'), h('ul', { class: 'checks-list' }, due.slice(0, 6).map(i => h('li', null,
    h('input', { type: 'checkbox', id: `do-${i.id}`, disabled: !(ctx.session.rights.check || i.by === ctx.session.id), onchange: guard(async () => { try { await checkItem(ctx, i); } finally { await redraw(); } }) }),
    h('label', { for: `do-${i.id}` }, i.text, i.due < P.ds(t) && h('small', { class: 'alert' }, 'en retard')), i.lead && h('span', { title: d.nick(i.lead) }, disc(d.look(i.lead), 32), h('span', { class: 'sr' }, d.nick(i.lead)))))),
    due.length > 6 && btn(`Voir les ${due.length} tâches`, () => openList(ctx, 'taches'), 'link'));
  const remind = dueNow(ctx, d, src);

  ctx.shell('accueil', h('h1', null, `Bonjour ${ctx.session.nick}`), h('div', { class: 'wide' }, h('p', { class: 'date' }, cap(long(t))), remind.map(o => h('p', { class: 'notice' }, `Rappel : ${titleOf(d, o)}, ${P.dn(o.date) === t ? 'aujourd’hui' : P.dn(o.date) === t + 1 ? 'demain' : long(P.dn(o.date))}${o.allDay ? '' : ` à ${clock(o.s)}`}`)), tiles,
    !open && h('p', { class: 'notice' }, 'Un parent doit encore t’ouvrir l’espace famille, dans Gestion. Ton espace privé fonctionne déjà.'),
    h('div', { class: 'cols' }, h('section', { class: 'soft' }, h('h2', null, 'La journée'), hol && h('p', { class: 'hol' }, hol),
      list.length ? h('ul', { class: 'today' }, list.map(row)) : h('p', { class: 'hint' }, 'Rien de prévu aujourd’hui.'),
      more > 0 && btn(`Voir les ${day.length} événements`, () => { st.view = 'jour'; ctx.space(open ? 'famille' : 'prive'); }, 'link'),
      next.length > 0 && h('p', { class: 'hint', id: 'tomorrow' }, `Demain : ${next.slice(0, 3).map(o => `${titleOf(d, o)}${o.allDay ? '' : ` ${clock(o.s)}`}`).join(', ')}${next.length > 3 ? '…' : ''}`),
      todo > 0 && h('p', { class: 'hint' }, `Dans les 7 jours : ${todo} sans responsable.`)), h('div', null, cards, chores, budget))),
    addButton(() => edit(ctx, d, 'accueil', null)));
}

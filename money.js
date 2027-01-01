// Écrans du budget, commun ou privé.
import * as B from './budget.js';
import * as V from './vault.js';
import { ds, wallNow, DAY, premier } from './planning.js';
import { COLORS, opt } from './calendar.js';
import { h, toast, btn, back, form, fail, field } from './ui.js';

const CATS = [['courses', 'Courses', 3], ['logement', 'Logement', 0], ['energie', 'Énergie', 1], ['transport', 'Transport', 9], ['assurances', 'Assurances', 5],
  ['sante', 'Santé', 4], ['enfants', 'Enfants', 8], ['loisirs', 'Loisirs', 2], ['vacances', 'Vacances', 7], ['abonnements', 'Abonnements', 6], ['divers', 'Divers', 9]].map(x => [...x, 'out'])
  .concat([['salaire', 'Salaire', 3, 'in'], ['allocations', 'Allocations', 0, 'in'], ['revenu', 'Autre revenu', 9, 'in']]);
const GIFT = { ref: 'versement', name: 'Versement', color: 7 };
const EVERY = [[1, 'Chaque mois'], [2, 'Tous les 2 mois'], [3, 'Chaque trimestre'], [6, 'Tous les 6 mois'], [12, 'Chaque année']];
const st = { month: null };
const today = () => ds(Math.floor(wallNow() / DAY));
const fmt = (d, o) => premier(new Date(d + 'T00:00:00Z').toLocaleDateString('fr-BE', { timeZone: 'UTC', ...o }));
const short = d => fmt(d, { day: 'numeric', month: 'short' });
const name = (i, year = true) => { const t = fmt(B.ms(i) + '-01', { month: 'long', ...(year && { year: 'numeric' }) }); return t[0].toUpperCase() + t.slice(1); };
const { euro } = B;
const tab = scope => scope === 'prive' ? 'prive' : 'budget';
const guard = fn => async () => { try { await fn(); } catch (x) { toast(x.message || 'Opération impossible.'); } };

async function load(ctx, scope) {
  const [{ items, damaged }, people] = await Promise.all([V.listItems(ctx.session), V.members()]);
  const mine = items.filter(i => i.space === scope), custom = mine.filter(i => i.k === 'bcat'), by = Object.fromEntries(custom.filter(c => c.cid).map(c => [c.cid, c]));
  const cats = CATS.map(([cid, n, color, kind]) => ({ name: n, color, kind, ...by[cid], id: by[cid]?.id, ref: cid, cid }))
    .concat(custom.filter(c => !c.cid).sort((a, b) => a.name.localeCompare(b.name)).map(c => ({ ...c, ref: c.id })));
  return { scope, damaged, cats, parents: people.filter(p => p.role === 'parent'), of: k => mine.filter(i => i.k === k),
    ops: mine.filter(i => i.k === 'op'), fixes: mine.filter(i => i.k === 'fix'), envs: mine.filter(i => i.k === 'env'),
    cat: r => r === 'versement' ? GIFT : cats.find(c => c.ref === r) || { name: 'Ancienne catégorie', color: 9 },
    nick: id => people.find(p => p.id === id)?.nick || 'Ancien membre' };
}
const put = (ctx, scope, { id, space, ...data }, more = {}) => V.saveItems(ctx.session, { ...more, puts: [{ id, space: scope, data }, ...(more.puts || [])] });

// Résumé du mois pour la page d'accueil
export async function monthSummary(ctx) {
  const d = await load(ctx, 'budget'), now = B.mi(today()), m = B.month(d, now, now), by = {};
  for (const o of m.ops) if (o.kind === 'out') by[o.cat] = (by[o.cat] || 0) + o.cents;
  return { name: name(now, false).toLowerCase(), total: m.spent, left: m.left, income: m.income, todo: m.todo.length + m.overdue.length,
    cats: Object.entries(by).map(([c, cents]) => ({ name: d.cat(c).name, color: d.cat(c).color, cents })).sort((a, b) => b.cents - a.cents) };
}
export async function budget(ctx, scope, switcher = null) {
  const d = await load(ctx, scope), old = scope === 'budget' ? await ctx.oldNotes(scope) : null;
  if (!ctx.alive()) return;
  const now = B.mi(today()), i = st.month ??= now, m = B.month(d, i, now), redraw = () => budget(ctx, scope, switcher);
  const go = n => { st.month = n; return redraw(); };
  const tile = (label, v, cls) => h('div', { class: `tile ${cls || ''}` }, h('span', null, label), h('strong', null, euro(v)));
  const day = +today().slice(8), before = i === now ? B.spentUntil(d.ops, i - 1, day) : B.month(d, i - 1, now).spent, diff = m.spent - before;
  const compare = before > 0 && i <= now && h('p', { class: 'hint' }, `${diff === 0 ? 'Autant de dépenses' : `${euro(Math.abs(diff))} de dépenses en ${diff > 0 ? 'plus' : 'moins'}`} par rapport à ${name(i - 1, false).toLowerCase()}${i === now ? ' au même jour' : ''} (${euro(before)}).`);
  const pay = x => guard(async () => {
    const date = x.date > today() ? today() : x.date;
    await put(ctx, scope, { k: 'op', kind: x.kind, cents: x.cents, cat: x.f.cat, date, payer: x.f.payer || '', note: x.f.name, by: ctx.session.id, fix: x.f.id, fixMonth: x.month });
    toast(x.kind === 'in' ? 'Revenu confirmé.' : 'Charge confirmée.'); await redraw();
  });
  const due = x => h('li', null, h('span', null, x.f.name, h('small', { class: x.date < today() ? 'alert' : '' }, `${euro(x.cents)}, ${x.kind === 'in' ? 'attendu' : 'prévu'} le ${short(x.date)}`)),
    h('span', { class: 'actions' }, btn(x.kind === 'in' ? 'Reçu' : 'Payé', pay(x)),
      btn('Ajuster', () => editOp(ctx, d, x.kind, { kind: x.kind, cents: x.cents, cat: x.f.cat, date: x.date > today() ? today() : x.date, payer: x.f.payer, note: x.f.name, fix: x.f.id, fixMonth: x.month }, redraw)),
      btn('Ignorer', guard(async () => { if (confirm(`Ignorer « ${x.f.name} » pour ce mois ?`)) { await put(ctx, scope, { ...x.f, skip: [...(x.f.skip || []), x.month] }); await redraw(); } }), 'link')));
  const todo = [...m.overdue, ...m.todo];

  const rows = d.cats.filter(c => c.kind === 'out').map(c => ({ c, e: B.envelope(d.envs, d.ops, c.ref, i), spent: B.sum(m.ops.filter(o => o.kind === 'out' && o.cat === c.ref)) }))
    .filter(r => r.e || r.spent).sort((a, b) => !!b.e - !!a.e || b.spent - a.spent);
  const gifts = B.sum(m.ops.filter(o => o.kind === 'out' && o.cat === 'versement'));
  const bar = r => {
    const pct = r.e.total > 0 ? Math.min(100, r.spent * 100 / r.e.total) : 100, fill = h('span'); fill.style.width = `${pct}%`;
    return h('div', { class: `bar ${r.e.state}`, 'aria-hidden': 'true' }, fill);
  };
  const status = e => e.state === 'over' ? `Dépassée de ${euro(-e.left)}` : `${e.state === 'near' ? 'Attention, reste' : 'Reste'} ${euro(e.left)}`;
  const catRow = r => h('li', { class: 'env' }, h('div', { class: 'row' }, h('span', { class: `dot c${r.c.color}` }, r.c.name), h('span', null, r.e ? `${euro(r.spent)} sur ${euro(r.e.total)}` : euro(r.spent))),
    r.e && bar(r), r.e && h('small', { class: r.e.state === 'ok' ? '' : 'alert' }, status(r.e) + (r.e.carried ? ` (${r.e.carried > 0 ? '' : '−'}${euro(Math.abs(r.e.carried))} reporté${r.e.carried > 0 ? '' : ' en moins'})` : '')));

  const sorted = [...m.ops].sort((a, b) => b.date.localeCompare(a.date) || (b.at || '').localeCompare(a.at || ''));
  const opRow = o => h('li', null, h('button', { type: 'button', class: `ev c${d.cat(o.cat).color}`, onclick: () => editOp(ctx, d, o.kind, o, redraw) },
    h('span', { class: 'when' }, short(o.date)), h('span', { class: 'what' }, h('strong', null, o.note || d.cat(o.cat).name),
      h('small', null, [d.cat(o.cat).name, o.payer && `${o.kind === 'in' ? 'de' : 'payé par'} ${d.nick(o.payer)}`].filter(Boolean).join(', '))),
    h('span', { class: `sum ${o.kind}` }, `${o.kind === 'in' ? '+' : '−'}${euro(o.cents)}`)));

  ctx.shell(tab(scope), h('div', { class: 'wide money' }, switcher,
    h('div', { class: 'row top' }, h('h1', null, scope === 'budget' ? 'Budget commun' : 'Mon budget privé'),
      h('span', { class: 'actions' }, btn('+ Dépense', () => editOp(ctx, d, 'out', null, redraw), 'primary'), btn('+ Revenu', () => editOp(ctx, d, 'in', null, redraw)))),
    h('p', { class: 'hint' }, scope === 'budget' ? 'Visible par les parents seulement.' : 'Personne d’autre que toi n’y a accès.'),
    d.damaged > 0 && h('p', { class: 'error', id: 'damaged' }, `Éléments abîmés ou modifiés : ${d.damaged}. Les totaux peuvent être incomplets.`),
    h('div', { class: 'row move' }, h('button', { type: 'button', 'aria-label': 'Mois précédent', onclick: () => go(i - 1) }, '‹'), h('strong', { id: 'month' }, name(i)),
      h('button', { type: 'button', 'aria-label': 'Mois suivant', onclick: () => go(i + 1) }, '›')),
    h('div', { class: 'tiles' }, tile('Revenus', m.income), tile('Dépenses', m.spent), tile('Reste', m.left, m.left < 0 ? 'neg' : '')),
    i >= now && (todo.length > 0 || m.prov > 0) && h('p', { id: 'forecast' }, 'Reste prévu en fin de mois : ', h('strong', null, euro(m.forecast)),
      h('small', null, m.prov ? `Charges à venir comprises. Les charges lissées comptent pour ${euro(m.prov)} ce mois-ci.` : 'Charges et revenus à confirmer compris.')),
    compare,
    todo.length > 0 && h('section', null, h('h2', null, 'À confirmer'), h('ul', { class: 'list', id: 'todo' }, todo.map(due))),
    h('div', { class: 'cols' },
      h('section', null, h('h2', null, 'Par catégorie'), rows.length || gifts ? h('ul', { class: 'envs' }, rows.map(catRow), gifts > 0 && h('li', { class: 'env' }, h('div', { class: 'row' }, h('span', { class: 'dot c7' }, 'Versements au budget commun'), h('span', null, euro(gifts))))) : h('p', { class: 'hint' }, 'Aucune dépense ce mois-ci.'),
        btn('Régler les enveloppes', () => envelopes(ctx, d, i, redraw))),
      h('div', null, h('h2', null, 'Opérations'), sorted.length ? h('ul', { class: 'ops' }, sorted.map(opRow)) : h('p', { class: 'hint' }, 'Aucune opération ce mois-ci.'))),
    h('div', { class: 'actions' }, btn('Charges fixes', () => fixes(ctx, scope, redraw)), btn('Catégories', () => cats(ctx, scope, redraw)),
      scope === 'prive' && ctx.session.spaces.budget && btn('Verser au budget commun', () => editOp(ctx, d, 'out', null, redraw, true))), old));
}

// ---------- Dépense, revenu ou versement
const amount = (id, cents) => h('input', { id, inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: cents ? B.plain(cents) : '' });
const readAmount = el => B.parse(el.value) ?? fail('Montant illisible. Exemple : 12,50');
const dateIn = (id, v) => h('input', { id, type: 'date', value: v || '' });
const catSelect = (d, kind, cur) => h('select', { id: 'op-cat' }, d.cats.filter(c => c.kind === kind && (!c.archived || c.ref === cur)).map(c => opt(c.ref, c.name, cur ?? (kind === 'out' ? 'courses' : 'salaire'))));
const payerSelect = (d, kind, cur) => h('select', { id: 'op-payer' }, opt('', 'Non précisé', cur), d.parents.map(p => opt(p.id, p.nick, cur)));
function withNew(ctx, d, kind, select) {
  const n = h('input', { id: 'cat-name', maxlength: 24, autocomplete: 'off' }), c = h('select', { id: 'cat-color' }, COLORS.map((x, i) => opt(i, x))), err = h('p', { class: 'error', role: 'alert' });
  const box = h('div', { class: 'sub', hidden: true }, field('cat-name', 'Nom de la catégorie', n), field('cat-color', 'Couleur', c), err, btn('Ajouter la catégorie', async () => {
    try { const id = await addCat(ctx, d, kind, n.value, +c.value); select.append(opt(id, n.value.trim(), id)); select.value = id; box.hidden = true; err.textContent = ''; } catch (x) { err.textContent = x.message; }
  }));
  return [field('op-cat', 'Catégorie', select), btn('+ Nouvelle catégorie', () => { box.hidden = !box.hidden; }, 'link'), box];
}
function editOp(ctx, d, kind, o, done, give = !!o?.giveId) {
  const { scope } = d, saved = o?.id, now = B.mi(today());
  if (o?.gift) return ctx.shell(tab(scope), back(done), h('h1', null, 'Versement'), h('dl', null, h('div', null, h('dt', null, 'Montant'), h('dd', null, euro(o.cents))), h('div', null, h('dt', null, 'De'), h('dd', null, d.nick(o.payer))), h('div', null, h('dt', null, 'Date'), h('dd', null, short(o.date)))),
    h('p', { class: 'hint' }, 'Ce versement se modifie depuis le budget privé de son auteur.'));
  const def = st.month === now || st.month == null ? today() : `${B.ms(st.month)}-01`;
  const $a = amount('op-amount', o?.cents), $d = dateIn('op-date', o?.date || def), $c = give ? null : catSelect(d, kind, o?.cat), $p = scope === 'budget' ? payerSelect(d, kind, o?.payer) : null;
  const $n = h('input', { id: 'op-note', maxlength: 120, autocomplete: 'off', value: o?.note || '' });
  const title = give ? 'Verser au budget commun' : saved ? 'Modifier' : kind === 'in' ? 'Nouveau revenu' : 'Nouvelle dépense';
  ctx.shell(tab(scope), back(done), h('h1', null, title),
    give && h('p', { class: 'hint' }, 'Dans le budget commun, les parents voient le montant, la date et ton nom. La note reste privée.'),
    form([field('op-amount', 'Montant (€)', $a), $c && withNew(ctx, d, kind, $c), field('op-date', 'Date', $d),
      $p && field('op-payer', kind === 'in' ? 'Reçu par (facultatif)' : 'Payé par (facultatif)', $p), field('op-note', 'Note (facultative)', $n)], 'Enregistrer', async () => {
      const cents = readAmount($a), date = $d.value || fail('Choisis une date.'), me = ctx.session.id;
      const op = { at: new Date().toISOString(), by: me, ...o, k: 'op', id: o?.id || V.newId(), kind, cents, date, cat: give ? 'versement' : $c.value, payer: $p?.value || '', note: $n.value.trim() }, puts = [];
      if (give) { op.giveId ||= V.newId(); puts.push({ id: op.giveId, space: 'budget', data: { k: 'op', kind: 'in', cents, date, cat: 'versement', payer: me, by: me, gift: true, note: '' } }); }
      await put(ctx, scope, op, { puts });
      st.month = B.mi(date); toast('Enregistré.'); await done();
    }),
    saved && btn('Supprimer', guard(async () => {
      if (!confirm(o.fix ? 'Supprimer ? L’échéance redeviendra « à confirmer ».' : give ? 'Supprimer ce versement, ici et dans le budget commun ?' : 'Supprimer cette opération ?')) return;
      await V.saveItems(ctx.session, { dels: [o.id, ...(o.giveId ? [o.giveId] : [])] }); toast('Supprimé.'); await done();
    }), 'bad'));
  $a.focus();
}

// ---------- Enveloppes
function envelopes(ctx, d, i, done) {
  const rows = d.cats.filter(c => c.kind === 'out').map(c => ({ c, e: B.envelope(d.envs, [], c.ref, i) })).filter(r => !r.c.archived || r.e)
    .map(r => ({ ...r, a: amount(`env-${r.c.ref}`, r.e?.cents), k: h('input', { id: `carry-${r.c.ref}`, type: 'checkbox', checked: !!r.e?.carry }) }));
  ctx.shell(tab(d.scope), back(done), h('h1', null, `Enveloppes de ${name(i).toLowerCase()}`),
    h('p', null, 'Un montant prévu par catégorie, valable ce mois-ci et repris les mois suivants. Laisse vide si tu n’en veux pas.'),
    h('p', { class: 'hint' }, '« Reporter » ajoute ce qui reste au mois suivant. Un dépassement est reporté aussi, en moins.'),
    form(rows.map(r => h('div', { class: 'envset' }, field(`env-${r.c.ref}`, r.c.name, r.a), h('div', { class: 'check' }, r.k, h('label', { for: r.k.id }, 'Reporter')))), 'Enregistrer', async () => {
      const puts = [];
      for (const r of rows) {
        const cents = r.a.value.trim() ? B.parse(r.a.value) ?? fail(`${r.c.name} : montant illisible.`) : 0, carry = r.k.checked;
        if (cents === (r.e?.cents || 0) && (!cents || carry === !!r.e?.carry)) continue;
        const same = d.envs.find(e => e.cat === r.c.ref && e.month === B.ms(i));
        puts.push({ id: same?.id, space: d.scope, data: { k: 'env', cat: r.c.ref, month: B.ms(i), cents, carry } });
      }
      if (puts.length) await V.saveItems(ctx.session, { puts });
      toast('Enveloppes enregistrées.'); await done();
    }));
}

// ---------- Charges et revenus fixes
async function fixes(ctx, scope, done) {
  const d = await load(ctx, scope); if (!ctx.alive()) return;
  const again = () => fixes(ctx, scope, done), now = B.mi(today()), live = d.fixes.filter(f => !f.until || f.until >= today());
  const avg = k => Math.round(live.filter(f => f.kind === k).reduce((a, f) => a + f.cents / f.every, 0));
  ctx.shell(tab(scope), back(done), h('h1', null, 'Charges et revenus fixes'),
    h('p', null, `En moyenne par mois : ${euro(avg('out'))} de charges, ${euro(avg('in'))} de revenus.`),
    h('div', { class: 'actions' }, btn('+ Charge fixe', () => editFix(ctx, d, 'out', null, again), 'primary'), btn('+ Revenu fixe', () => editFix(ctx, d, 'in', null, again))),
    d.fixes.length ? h('ul', null, [...d.fixes].sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name)).map(f => { const n = B.nextDue(f, d.ops, Math.max(now, B.mi(f.since)));
      return h('li', null, h('button', { type: 'button', class: `ev c${d.cat(f.cat).color}`, onclick: () => editFix(ctx, d, f.kind, f, again) }, h('span', { class: 'what' }, h('strong', null, f.name),
        h('small', null, `${EVERY.find(e => e[0] === f.every)[1]}${B.smoothed(f) ? ', lissée' : ''}, ${n ? `prochaine échéance le ${fmt(n, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'terminée'}`)), h('span', { class: `sum ${f.kind}` }, `${f.kind === 'in' ? '+' : '−'}${euro(f.cents)}`))); })) : h('p', { class: 'empty' }, 'Rien pour l’instant. Exemples : loyer, énergie, assurances, salaire.'));
}
function editFix(ctx, d, kind, f, done) {
  const { scope } = d, $t = h('input', { id: 'fix-name', maxlength: 60, autocomplete: 'off', value: f?.name || '' }), $a = amount('op-amount', f?.cents), $c = catSelect(d, kind, f?.cat ?? (kind === 'out' ? 'logement' : 'salaire'));
  const $e = h('select', { id: 'fix-every' }, EVERY.map(([v, t]) => opt(v, t, f?.every ?? 1))), $d = dateIn('fix-date', f?.date || today()), $u = dateIn('fix-until', f?.until), $s = h('input', { id: 'fix-smooth', type: 'checkbox', checked: f ? !!f.smooth : true });
  const $p = scope === 'budget' ? payerSelect(d, kind, f?.payer) : null, info = h('p', { class: 'hint' });
  const smooth = h('div', null, h('div', { class: 'check' }, $s, h('label', { for: 'fix-smooth' }, 'Lisser sur l’année ou la période')), info);
  const sync = () => { smooth.hidden = kind === 'in' || +$e.value === 1; const c = B.parse($a.value); info.textContent = c ? `Compte pour environ ${euro(Math.round(c / +$e.value))} par mois dans le « reste prévu ». Si l’échéance est proche, cela ne suffira pas la première fois.` : ''; };
  $e.addEventListener('change', sync); $a.addEventListener('input', sync); sync();
  ctx.shell(tab(scope), back(done), h('h1', null, f ? 'Modifier' : kind === 'in' ? 'Nouveau revenu fixe' : 'Nouvelle charge fixe'),
    form([field('fix-name', 'Nom', $t), field('op-amount', 'Montant à chaque échéance (€)', $a), withNew(ctx, d, kind, $c), field('fix-every', 'Fréquence', $e), smooth, field('fix-date', 'Une échéance connue, passée ou à venir', $d),
      field('fix-until', 'Jusqu’au (facultatif)', $u), $p && field('op-payer', kind === 'in' ? 'Reçu par (facultatif)' : 'Payé par (facultatif)', $p)], 'Enregistrer', async () => {
      const v = { name: $t.value.trim() || fail('Donne un nom.'), cents: readAmount($a), cat: $c.value, every: +$e.value, date: $d.value || fail('Choisis une date.'), until: $u.value || null, smooth: kind === 'out' && +$e.value > 1 && $s.checked, payer: $p?.value || '' };
      if (v.until && v.until < v.date) fail('La fin est avant la première échéance.');
      await put(ctx, scope, { k: 'fix', kind, since: `${today().slice(0, 7)}-01`, skip: [], ...f, ...v }); toast('Enregistré.'); await done();
    }),
    f?.skip?.length > 0 && h('section', null, h('h2', null, 'Mois ignorés'), h('ul', { class: 'list' }, f.skip.map(m => h('li', null, h('span', null, name(B.mi(m))), btn('Rétablir', guard(async () => { await put(ctx, scope, { ...f, skip: f.skip.filter(x => x !== m) }); await done(); })))))),
    f && btn('Supprimer', guard(async () => { if (confirm(`Supprimer « ${f.name} » ? Les paiements déjà enregistrés sont gardés.`)) { await V.saveItems(ctx.session, { dels: [f.id] }); toast('Supprimé.'); await done(); } }), 'bad'));
}

// ---------- Catégories
async function addCat(ctx, d, kind, n, color) {
  n = n.trim() || fail('Donne un nom.');
  if (d.cats.some(c => c.kind === kind && c.name.toLowerCase() === n.toLowerCase())) fail('Cette catégorie existe déjà.');
  const id = V.newId();
  await V.saveItems(ctx.session, { puts: [{ id, space: d.scope, data: { k: 'bcat', name: n, color, kind } }] });
  return id;
}
async function cats(ctx, scope, done) {
  const d = await load(ctx, scope); if (!ctx.alive()) return;
  const again = () => cats(ctx, scope, done), n = h('input', { id: 'cat-name', maxlength: 24, autocomplete: 'off' }), c = h('select', { id: 'cat-color' }, COLORS.map((x, i) => opt(i, x))), k = h('select', { id: 'cat-kind' }, opt('out', 'Dépenses'), opt('in', 'Revenus'));
  const save = async (x, change) => { await put(ctx, scope, { id: x.id, k: 'bcat', cid: x.cid, name: x.name, color: x.color, kind: x.kind, archived: x.archived, ...change }); await again(); };
  const list = kind => h('ul', { class: 'list' }, d.cats.filter(x => x.kind === kind).map(x => h('li', null, h('span', { class: `dot c${x.color}` }, x.name, x.archived && h('small', null, ' (archivée)')), h('span', { class: 'actions' },
    btn('Renommer', guard(async () => { const t = prompt('Nouveau nom', x.name)?.trim().slice(0, 24); if (!t || t === x.name) return; if (d.cats.some(y => y !== x && y.kind === kind && y.name.toLowerCase() === t.toLowerCase())) fail('Ce nom existe déjà.'); await save(x, { name: t }); })),
    btn(x.archived ? 'Réactiver' : 'Archiver', guard(() => save(x, { archived: !x.archived })))))));
  ctx.shell(tab(scope), back(done), h('h1', null, 'Catégories du budget'), h('section', null, h('h2', null, 'Dépenses'), list('out')), h('section', null, h('h2', null, 'Revenus'), list('in')),
    h('section', null, h('h2', null, 'Ajouter'), form([field('cat-name', 'Nom', n), field('cat-kind', 'Pour', k), field('cat-color', 'Couleur', c)], 'Ajouter', async () => { await addCat(ctx, d, k.value, n.value, +c.value); await again(); })));
}

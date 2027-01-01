// Briques d'écran. Tout texte passe par des nœuds texte : jamais d'innerHTML.
const root = document.getElementById('app'), toastEl = document.getElementById('toast');

// Espaces insécables du français, pour qu'un « ? » ou un « » » ne se retrouve jamais seul à la ligne
const fine = t => t.replace(/« /g, '«\u00a0').replace(/ (?=[»?!:;%€])/g, '\u00a0');
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false).map(k => typeof k === 'string' ? fine(k) : k));
  return el;
}
export const show = (...kids) => { root.replaceChildren(...kids.filter(Boolean)); scrollTo(0, 0); root.querySelector('[autofocus]')?.focus(); };
let toastTimer;
export function toast(msg) {
  toastEl.textContent = msg; toastEl.className = 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.className = ''; }, 3000);
}
export const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
export const back = fn => btn('← Retour', fn, 'link');
export const page = (...kids) => h('main', { class: 'narrow' }, ...kids);

// Formulaire avec bouton bloqué pendant le calcul et message d'erreur lisible.
export function form(fields, label, submit) {
  const err = h('p', { class: 'error', role: 'alert' }), b = h('button', { class: 'primary' }, label);
  return h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    if (b.disabled) return;
    err.textContent = ''; b.disabled = true; b.textContent = 'Un instant…';
    await new Promise(r => setTimeout(r, 30));
    try { await submit(); } catch (x) { err.textContent = x.message || 'Opération impossible.'; }
    b.disabled = false; b.textContent = label;
  } }, ...fields, err, b);
}
export const fail = m => { throw new Error(m); };
export const secretInput = (id, props) => h('input', { id, type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'data-1p-ignore': true, 'data-lpignore': 'true', ...props });
export const field = (id, label, input, hint) => h('div', { class: 'field' }, h('label', { for: id }, label), input, hint && h('p', { class: 'hint' }, hint));

// Avatars et couleurs. Dessins fixes, écrits ici : aucune donnée de l'utilisateur n'y entre.
import { h } from './ui.js';
const INK = '#2e2338', eyes = (a, b, y) => `<g fill="${INK}"><circle cx="${a}" cy="${y}" r="2.6"/><circle cx="${b}" cy="${y}" r="2.6"/></g>`;
const ANIMALS = [
  ['Renard', `<circle cx="31" cy="33" r="25" fill="#f2a65a"/><path d="M11 24l2-20 15 11zM51 24l-2-20-15 11z" fill="#d9803a"/><path d="M15 37q16 24 32 0-8-7-16-1-8-6-16 1z" fill="#fff"/>${eyes(22, 40, 30)}<circle cx="31" cy="40" r="3.2" fill="${INK}"/>`],
  ['Hibou', `<circle cx="31" cy="31" r="27" fill="#9db8d9"/><path d="M8 18l3-14 13 7zM54 18L51 4l-13 7z" fill="#7d9bc2"/><circle cx="21" cy="28" r="9.5" fill="#fff"/><circle cx="41" cy="28" r="9.5" fill="#fff"/><g fill="${INK}"><circle cx="21" cy="28" r="4.2"/><circle cx="41" cy="28" r="4.2"/></g><path d="M27 37h8l-4 8z" fill="#e0912f"/>`],
  ['Lapin', `<path d="M20 26Q11 1 20 1q8 0 8 24zM42 26q9-25 0-25-8 0-8 24z" fill="#d48fb0"/><circle cx="31" cy="39" r="21" fill="#f3c6d9"/>${eyes(23, 39, 37)}<path d="M27.5 43h7l-3.5 4.500z" fill="#8f2649"/>`],
  ['Grenouille', `<circle cx="18" cy="17" r="10" fill="#6fa36a"/><circle cx="44" cy="17" r="10" fill="#6fa36a"/><ellipse cx="31" cy="37" rx="28" ry="22" fill="#8fc389"/><g fill="${INK}"><circle cx="18" cy="17" r="4.2"/><circle cx="44" cy="17" r="4.2"/></g><path d="M17 41q14 12 28 0" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`],
  ['Chat', `<path d="M9 28L11 4l16 11zM53 28L51 4 35 15z" fill="#8b8499"/><circle cx="31" cy="35" r="24" fill="#a9a2b6"/>${eyes(22, 40, 33)}<path d="M28 39h6l-3 4z" fill="#e58aa5"/><path d="M4 38l11 2M4 46l11-2M58 38l-11 2M58 46l-11-2" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`],
  ['Ours', `<circle cx="13" cy="14" r="9" fill="#8a5a3c"/><circle cx="49" cy="14" r="9" fill="#8a5a3c"/><circle cx="31" cy="34" r="26" fill="#a9714e"/><ellipse cx="31" cy="43" rx="12" ry="9" fill="#ecd3bd"/>${eyes(21, 41, 30)}<ellipse cx="31" cy="39" rx="4" ry="3" fill="${INK}"/>`],
  ['Panda', `<circle cx="12" cy="14" r="9" fill="${INK}"/><circle cx="50" cy="14" r="9" fill="${INK}"/><circle cx="31" cy="34" r="26" fill="#f4f1f7" stroke="#cfc7d8" stroke-width="1.5"/><ellipse cx="20" cy="32" rx="7" ry="8.5" fill="${INK}"/><ellipse cx="42" cy="32" rx="7" ry="8.5" fill="${INK}"/><circle cx="21" cy="31" r="2.6" fill="#fff"/><circle cx="41" cy="31" r="2.6" fill="#fff"/><ellipse cx="31" cy="43" rx="3.6" ry="2.8" fill="${INK}"/>`],
  ['Poussin', `<path d="M31 10q-6-8 0-10 1 4 6 2-1 6-6 8z" fill="#e0912f"/><circle cx="31" cy="35" r="26" fill="#ffd95a"/>${eyes(21, 41, 32)}<path d="M24 38h14l-7 8z" fill="#e0782f"/><g fill="#f5a86b"><circle cx="14" cy="40" r="4"/><circle cx="48" cy="40" r="4"/></g>`]];
// Nom, fond, texte : contraste d'au moins 4,5 pour chacun.
export const TINTS = [['Bleu', '#1f4fd8', '#ffffff'], ['Orange', '#ffab2e', INK], ['Violet', '#7b2cbf', '#ffffff'], ['Vert', '#0a7a4b', '#ffffff'],
  ['Rose', '#c2185b', '#ffffff'], ['Turquoise', '#0b7285', '#ffffff'], ['Rouge', '#b3261e', '#ffffff'], ['Jaune', '#f7d04a', INK]];
const FAMILY = '#4a3b63';

export function avatar(i, size) {
  const el = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 62 62" width="${size}" height="${size}" aria-hidden="true">${ANIMALS[i][1]}</svg>`, 'image/svg+xml').documentElement;
  return document.importNode(el, true);
}
export const disc = (look, size) => { const el = h('span', { class: 'disc' }, avatar(look.a, Math.round(size * .8))); el.style.width = el.style.height = `${size}px`; return el; };
// Fond à la couleur des personnes : la première porte le texte, les autres occupent la droite.
export function paint(el, looks) {
  const c = looks.map(l => TINTS[l.c]);
  el.style.color = c.length ? c[0][2] : '#ffffff';
  if (c.length < 2) el.style.background = c.length ? c[0][1] : FAMILY;
  else {
    const step = 42 / (c.length - 1), stops = [`${c[0][1]} 58%`];
    c.slice(1).forEach((x, i) => stops.push(`${x[1]} ${58 + i * step}%`, `${x[1]} ${58 + (i + 1) * step}%`));
    el.style.background = `linear-gradient(100deg, ${stops.join(', ')})`;
  }
  return el;
}
export const tint = look => TINTS[look.c][1];
// Choix de l'avatar et de la couleur
export function lookPicker(cur) {
  const v = { ...cur }, group = (key, title, n, draw) => h('fieldset', null, h('legend', null, title), h('div', { class: 'picks' }, Array.from({ length: n }, (_, i) => {
    const id = `${key}-${i}`, input = h('input', { type: 'radio', name: key, id, checked: i === v[key], onchange: () => { v[key] = i; } });
    return h('span', { class: 'pick' }, input, draw(i, id));
  })));
  return { value: () => ({ ...v }), el: [
    group('a', 'Avatar', ANIMALS.length, (i, id) => h('label', { for: id }, avatar(i, 46), h('span', { class: 'sr' }, ANIMALS[i][0]))),
    group('c', 'Couleur', TINTS.length, (i, id) => { const s = h('span', { class: 'swatch' }); s.style.background = TINTS[i][1]; return h('label', { for: id }, s, h('span', { class: 'sr' }, TINTS[i][0])); })] };
}

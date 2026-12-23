import { h, s } from './dom.js';

const PLOT = 150;
const TOP = 18;
const AXIS = 22;
const LEFT = 34;

// Coluna com topo arredondado e base reta.
function column(x, y, w, height) {
  const r = Math.min(4, w / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + height}Z`;
}

// Cartão de gráfico. items: [{ label, tick, value, text, segments? }]
// - value: altura da coluna (null = sem dado); text: valor por extenso.
// - segments: em vez de coluna, blocos [{from,to}] no eixo vertical (de cima para baixo).
// O valor tocado aparece na linha acima do gráfico, onde o dedo não cobre.
export function chartCard({ title, hint, items, max, ticks, tickText, color, width, columns, inverted, peak }) {
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' }, hint);
  const slot = (width - LEFT) / items.length;
  const barW = Math.min(24, Math.max(1.5, slot - Math.max(2, slot * 0.3)));
  const y = (v) => TOP + (inverted ? v / max : 1 - v / max) * PLOT;
  const cx = (i) => LEFT + slot * (i + 0.5);

  const svg = s('svg', {
    class: 'chart', width, height: TOP + PLOT + AXIS, viewBox: `0 0 ${width} ${TOP + PLOT + AXIS}`,
    role: 'img', tabindex: 0, 'aria-label': `${title}. Use as setas para percorrer os valores.`,
  });
  for (const t of ticks) {
    svg.append(
      s('line', { x1: LEFT, x2: width, y1: y(t), y2: y(t), class: t === 0 && !inverted ? 'axis' : 'grid' }),
      s('text', { x: LEFT - 6, y: y(t) + 4, 'text-anchor': 'end' }, tickText(t)),
    );
  }
  const cursor = s('rect', { class: 'cursor', y: TOP, height: PLOT, width: Math.max(slot, 4), visibility: 'hidden' });
  svg.append(cursor);

  items.forEach((item, i) => {
    const x = cx(i) - barW / 2;
    for (const seg of item.segments ?? []) {
      const height = Math.max(3, y(seg.to) - y(seg.from));
      const top = Math.min(y(seg.from), TOP + PLOT - height);
      svg.append(s('rect', { x, y: top, width: barW, height, rx: Math.min(3, barW / 2), fill: color }));
    }
    if (item.value) svg.append(s('path', { d: column(x, y(item.value), barW, y(0) - y(item.value)), fill: color }));
    if (item.tick) svg.append(s('text', { x: cx(i), y: TOP + PLOT + 16, 'text-anchor': 'middle' }, item.tick));
  });

  if (peak) {
    const values = items.map((d) => d.value ?? 0);
    const top = Math.max(...values);
    const i = values.indexOf(top);
    if (top > 0) {
      const x = Math.min(width - 30, Math.max(LEFT + 34, cx(i)));
      svg.append(s('text', { x, y: y(top) - 5, 'text-anchor': 'middle', class: 'peak' }, items[i].text));
    }
  }

  let selected = null;
  const select = (i) => {
    selected = i;
    if (i === null) {
      cursor.setAttribute('visibility', 'hidden');
      readout.replaceChildren(hint);
      return;
    }
    cursor.setAttribute('visibility', 'visible');
    cursor.setAttribute('x', cx(i) - Math.max(slot, 4) / 2);
    readout.replaceChildren(h('strong', {}, items[i].text), ` · ${items[i].label}`);
  };
  const point = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left - LEFT;
    select(Math.min(items.length - 1, Math.max(0, Math.floor(px / slot))));
  };
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointermove', point);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') select(null); });
  svg.addEventListener('blur', () => select(null));
  svg.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const from = selected ?? (step > 0 ? -1 : items.length);
    select(Math.min(items.length - 1, Math.max(0, from + step)));
  });

  const rows = items.filter((d) => d.value || d.segments?.length);
  return h('section', { class: 'card' },
    h('h2', {}, title), readout, svg,
    h('details', {}, h('summary', {}, 'Ver tabela'),
      h('table', {},
        h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, rows.map((d) => h('tr', {}, h('td', {}, d.label), h('td', {}, d.text)))))));
}

// Escala com até ~4 divisões em passos "redondos".
export function scale(maxValue, steps) {
  const step = steps.find((x) => maxValue / x <= 4) ?? Math.ceil(maxValue / 4 / steps.at(-1)) * steps.at(-1);
  const max = Math.max(1, Math.ceil(maxValue / step)) * step;
  return { max, ticks: Array.from({ length: max / step + 1 }, (_, i) => i * step) };
}

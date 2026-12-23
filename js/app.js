import {
  HOUR, MIN, checkMeal, finishMeal, formatDuration, gaps, sortMeals, startMeal, stats, status, toCsv,
} from './core.js';
import { chartCard, scale } from './charts.js';
import { h } from './dom.js';
import { KEY, load, save } from './store.js';

const $ = (id) => document.getElementById(id);
const DAY = 24 * HOUR;

let meals = load();
let view = 'now';
let period = 7;

const fmt = (options) => {
  const f = new Intl.DateTimeFormat('pt-BR', options);
  return (ts) => f.format(ts);
};
const time = fmt({ hour: '2-digit', minute: '2-digit' });
const shortDate = fmt({ day: '2-digit', month: '2-digit' });
const weekday = (ts) => fmt({ weekday: 'short' })(ts).replace('.', '');
const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' });

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function dayName(ts) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(ts, Date.now())) return 'hoje';
  if (sameDay(ts, yesterday)) return 'ontem';
  return longDate(ts);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Grava antes de atualizar a tela; se falhar, a tela continua mostrando o que está salvo.
function commit(next) {
  try {
    save(next);
  } catch {
    alert('Não foi possível salvar neste aparelho. O registro não foi feito.');
    return false;
  }
  meals = next;
  render();
  return true;
}

/* ---------- Agora ---------- */

function renderNow() {
  const now = Date.now();
  const st = status(meals);
  document.body.dataset.state = st.state;

  $('empty').hidden = st.state !== 'empty';
  $('live').hidden = st.state === 'empty';
  if (st.state === 'empty') return;

  const fasting = st.state === 'fasting';
  $('state-label').textContent = fasting ? 'Em jejum há' : 'Comendo há';
  $('since').textContent = fasting
    ? `Última refeição terminou ${dayName(st.since)} às ${time(st.since)}`
    : `Refeição iniciada ${dayName(st.since)} às ${time(st.since)}`;
  $('last-note').textContent = fasting ? st.meal.note : '';
  $('last-note').hidden = !(fasting && st.meal.note);
  $('toggle').textContent = fasting ? 'Iniciar refeição' : 'Encerrar refeição';
  $('cancel-meal').hidden = fasting;

  const recent = stats(meals, 7, now);
  $('tile-today').textContent = recent.perDay.at(-1).count;
  const previous = gaps(meals).at(-1);
  $('tile-previous').textContent = previous ? formatDuration(previous.ms) : '–';
  $('tile-average').textContent = recent.average === null ? '–' : formatDuration(recent.average);

  const from = now - DAY;
  const marks = meals.filter((m) => (m.end ?? now) > from).map((m) => {
    const start = Math.max(m.start, from);
    const end = m.end ?? now;
    const left = ((start - from) / DAY) * 100;
    return h('span', { class: 'strip-meal', style: `left:${left}%;width:${((end - start) / DAY) * 100}%` });
  });
  $('strip').replaceChildren(...marks);
  $('strip').setAttribute('aria-label', `Últimas 24 horas: ${plural(marks.length, 'refeição', 'refeições')}`);
  $('strip-start').textContent = `${dayName(from)} ${time(from)}`;
  tick();
}

function tick() {
  const st = status(meals);
  if (st.state === 'empty') return;
  const total = Math.max(0, Math.floor((Date.now() - st.since) / 1000));
  const parts = [];
  const hours = Math.floor(total / 3600);
  if (hours) parts.push([hours, 'h']);
  parts.push([hours ? String(Math.floor(total / 60) % 60).padStart(2, '0') : Math.floor(total / 60), 'min']);
  $('elapsed').replaceChildren(...parts.map(([n, unit]) => h('span', {}, String(n), h('small', {}, unit))));
  $('seconds').textContent = `${String(total % 60).padStart(2, '0')}s`;
}

$('toggle').addEventListener('click', () => {
  const st = status(meals);
  if (st.state === 'fasting') {
    commit(startMeal(meals, Date.now(), newId()));
  } else if (st.state === 'eating' && commit(finishMeal(meals, Date.now()))) {
    openEditor(meals.find((m) => m.id === st.meal.id), 'finish');
  }
});
$('cancel-meal').addEventListener('click', () => {
  const st = status(meals);
  if (st.state === 'eating' && confirm('Descartar esta refeição e voltar ao jejum anterior?')) {
    commit(meals.filter((m) => m.id !== st.meal.id));
  }
});
$('first-start').addEventListener('click', () => commit(startMeal(meals, Date.now(), newId())));
$('first-past').addEventListener('click', () => openEditor(null, 'add'));

/* ---------- Editor de refeição ---------- */

const toField = (ts) => {
  const d = new Date(ts);
  return new Date(ts - d.getTimezoneOffset() * MIN).toISOString().slice(0, 16);
};
const fromField = (value) => new Date(value).getTime();

let editing = null;

function openEditor(meal, mode) {
  const now = Date.now();
  editing = { meal: meal ?? { id: newId(), start: now - 30 * MIN, end: now, note: '' }, mode };
  const m = editing.meal;
  $('editor-title').textContent = { finish: 'O que você comeu?', add: 'Adicionar refeição', edit: 'Editar refeição' }[mode];
  $('editor-sub').hidden = mode !== 'finish';
  $('f-note').value = m.note;
  $('f-start').value = toField(m.start);
  $('f-end').value = m.end === null ? '' : toField(m.end);
  $('f-start').max = $('f-end').max = toField(now);
  $('end-row').hidden = m.end === null;
  $('times').open = mode !== 'finish';
  $('editor-error').textContent = '';
  $('editor-cancel').textContent = mode === 'finish' ? 'Pular' : 'Cancelar';
  $('editor-resume').hidden = mode !== 'finish';
  $('editor-delete').hidden = mode !== 'edit';
  $('editor').showModal();
  // Só abre o teclado direto quando a nota é o objetivo.
  $(mode === 'finish' ? 'f-note' : 'editor-title').focus();
}

$('editor-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = editing.meal;
  // Só troca o horário se o campo mudou, para não perder os segundos do registro original.
  const read = (field, original) =>
    (original !== null && field.value === toField(original) ? original : fromField(field.value));
  const candidate = {
    ...m,
    start: read($('f-start'), m.start),
    end: m.end === null ? null : read($('f-end'), m.end),
    note: $('f-note').value.trim(),
  };
  const { meal, error } = checkMeal(meals, candidate, Date.now());
  if (error) {
    $('times').open = true;
    $('editor-error').textContent = error;
    return;
  }
  if (commit([...meals.filter((x) => x.id !== meal.id), meal])) $('editor').close();
});
$('editor-cancel').addEventListener('click', () => $('editor').close());
$('editor-resume').addEventListener('click', () => {
  if (commit(meals.map((m) => (m.id === editing.meal.id ? { ...m, end: null } : m)))) $('editor').close();
});
$('editor-delete').addEventListener('click', () => {
  if (confirm('Excluir esta refeição? Isso não pode ser desfeito.') &&
      commit(meals.filter((m) => m.id !== editing.meal.id))) $('editor').close();
});

/* ---------- Histórico ---------- */

function renderHistory() {
  const before = new Map(gaps(meals).map((g) => [g.mealId, g.ms]));
  const groups = [];
  for (const m of sortMeals(meals).reverse()) {
    if (!groups.length || !sameDay(groups.at(-1)[0].start, m.start)) groups.push([]);
    groups.at(-1).push(m);
  }
  $('export').disabled = !meals.length;
  if (!groups.length) {
    $('history-list').replaceChildren(h('p', { class: 'muted' }, 'Nenhuma refeição registrada ainda.'));
    return;
  }
  $('history-list').replaceChildren(...groups.map((group) => h('section', {},
    h('h2', { class: 'day' }, h('strong', {}, dayName(group[0].start)), h('span', {}, plural(group.length, 'refeição', 'refeições'))),
    h('ul', { class: 'card list' }, group.map((m) => {
      const next = m.end !== null && !sameDay(m.start, m.end) ? ` (${shortDate(m.end)})` : '';
      return h('li', {}, h('button', { type: 'button', onclick: () => openEditor(m, 'edit') },
        h('span', { class: 'row' },
          h('strong', {}, m.end === null ? `${time(m.start)} – agora` : `${time(m.start)} – ${time(m.end)}${next}`),
          h('span', { class: 'muted' }, m.end === null ? 'em andamento' : formatDuration(m.end - m.start))),
        m.note && h('span', { class: 'note' }, m.note),
        before.has(m.id) && h('span', { class: 'gap' }, `após ${formatDuration(before.get(m.id))} de jejum`)));
    })))));
}

$('add').addEventListener('click', () => openEditor(null, 'add'));
$('export').addEventListener('click', async () => {
  const d = toField(Date.now()).slice(0, 10);
  const file = new File([toCsv(meals)], `breaktimer-${d}.csv`, { type: 'text/csv' });
  // No iPhone, um app instalado não baixa arquivos bem: usa a folha de compartilhamento.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

/* ---------- Estatísticas ---------- */

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function renderStats() {
  const st = stats(meals, period, Date.now());
  document.querySelectorAll('[data-period]').forEach((b) =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.period) === period)));
  const none = !st.perDay.some((d) => d.segments.length);
  $('stats-empty').hidden = !none;
  $('stats-body').hidden = none;
  if (none) return;

  const dur = (ms) => (ms === null ? '–' : formatDuration(ms));
  $('s-average').textContent = dur(st.average);
  $('s-longest').textContent = dur(st.longest);
  $('s-meals').textContent = st.mealsPerDay === null ? '–' : decimal.format(st.mealsPerDay);
  $('s-short').textContent = st.gapCount ? `${st.short} de ${st.gapCount}` : '–';

  const width = Math.floor($('charts').clientWidth - 32);
  const every = period === 7 ? 1 : period === 30 ? 7 : 21;
  const base = st.perDay.map((d, i) => ({
    label: `${weekday(d.day)}, ${shortDate(d.day)}`,
    tick: (period - 1 - i) % every === Math.floor(every / 2) ? (every === 1 ? weekday(d.day) : shortDate(d.day)) : null,
  }));
  const fast = 'var(--fast)';
  const eat = 'var(--eat)';
  const longest = scale((st.longest ?? HOUR) / HOUR, [1, 2, 4, 6, 12, 24]);
  const count = scale(Math.max(...st.perDay.map((d) => d.count)), [1, 2, 5, 10]);
  const bins = scale(Math.max(1, ...st.bins.map((b) => b.count)), [1, 2, 5, 10, 20, 50, 100]);

  $('charts').replaceChildren(
    chartCard({
      title: 'Duração dos jejuns', hint: 'Quantos jejuns em cada faixa', width, color: fast, ...bins,
      tickText: String, peak: true, columns: ['Faixa', 'Jejuns'],
      items: st.bins.map((b) => ({ label: b.label, tick: b.label, value: b.count, text: String(b.count) })),
    }),
    chartCard({
      title: 'Maior jejum por dia', hint: 'No dia em que o jejum terminou', width, color: fast, ...longest,
      tickText: (t) => `${t}h`, peak: true, columns: ['Dia', 'Maior jejum'],
      items: st.perDay.map((d, i) => ({
        ...base[i], value: d.longest === null ? null : d.longest / HOUR,
        text: d.longest === null ? 'Sem dados' : formatDuration(d.longest),
      })),
    }),
    chartCard({
      title: 'Refeições por dia', hint: 'Inclui lanches registrados', width, color: eat, ...count,
      tickText: String, peak: true, columns: ['Dia', 'Refeições'],
      items: st.perDay.map((d, i) => ({ ...base[i], value: d.count, text: String(d.count) })),
    }),
    chartCard({
      title: 'Horários em que você come', hint: 'Cada marca é uma refeição', width, color: eat,
      max: 24, ticks: [0, 6, 12, 18, 24], inverted: true, tickText: (t) => `${t}h`, columns: ['Dia', 'Horários'],
      items: st.perDay.map((d, i) => ({
        ...base[i], segments: d.segments,
        text: d.segments.map((x) => `${clock(x.from)}–${clock(x.to)}`).join(', ') || 'Sem dados',
      })),
    }),
  );
}
const clock = (hours) => {
  const m = Math.floor(hours * 60 + 1e-6);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

document.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => {
  period = Number(b.dataset.period);
  renderStats();
}));

/* ---------- Navegação e ciclo de vida ---------- */

function render() {
  for (const id of ['now', 'history', 'stats']) $(`view-${id}`).hidden = id !== view;
  document.querySelectorAll('[data-view]').forEach((b) => {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  renderNow();
  if (view === 'history') renderHistory();
  if (view === 'stats') renderStats();
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  view = b.dataset.view;
  render();
  scrollTo(0, 0);
}));

setInterval(() => {
  if (document.hidden) return;
  // A cada minuto cheio atualiza também a faixa de 24h, "hoje"/"ontem" e os indicadores.
  if (new Date().getSeconds() === 0) renderNow();
  else tick();
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
addEventListener('storage', (e) => { if (e.key === KEY) { meals = load(); render(); } });
let lastWidth = innerWidth;
addEventListener('resize', () => {
  if (innerWidth !== lastWidth) { lastWidth = innerWidth; render(); }
});

const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = standalone || !/iPhone|iPad|iPod/.test(navigator.userAgent);

render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

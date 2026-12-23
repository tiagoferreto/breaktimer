// Regras e cálculos puros (sem DOM), testáveis com `npm test`.
// Uma refeição é { id, start, end, note }: horários em ms; end === null = em andamento.
// O jejum não é guardado: é sempre o intervalo entre o fim de uma refeição e o início da próxima.

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const SHORT_GAP = 2 * HOUR;

export const GAP_BINS = [
  { label: '< 1h', max: HOUR },
  { label: '1–2h', max: 2 * HOUR },
  { label: '2–4h', max: 4 * HOUR },
  { label: '4–8h', max: 8 * HOUR },
  { label: '8–12h', max: 12 * HOUR },
  { label: '12h +', max: Infinity },
];

const pad = (n) => String(n).padStart(2, '0');

export const sortMeals = (meals) => [...meals].sort((a, b) => a.start - b.start);

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / MIN));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h ${pad(m)}min` : `${h}h`;
}

export function status(meals) {
  const last = sortMeals(meals).at(-1);
  if (!last) return { state: 'empty' };
  return last.end === null
    ? { state: 'eating', since: last.start, meal: last }
    : { state: 'fasting', since: last.end, meal: last };
}

export function startMeal(meals, now, id) {
  const current = status(meals);
  if (current.state === 'eating') return meals;
  // Se o relógio do aparelho voltou, não deixa a nova refeição sobrepor a anterior.
  const start = Math.max(now, current.since ?? now);
  return [...meals, { id, start, end: null, note: '' }];
}

export function finishMeal(meals, now) {
  const current = status(meals);
  if (current.state !== 'eating') return meals;
  const end = Math.max(now, current.since);
  return meals.map((m) => (m.id === current.meal.id ? { ...m, end } : m));
}

// Valida uma refeição criada/editada. Retorna { meal } (possivelmente ajustada) ou { error }.
// Os campos do formulário têm precisão de minuto e os registros por botão têm segundos;
// por isso sobreposições menores que 1 minuto são encostadas no vizinho em vez de recusadas.
export function checkMeal(meals, candidate, now) {
  const meal = { ...candidate };
  if (!Number.isFinite(meal.start)) return { error: 'Informe o início da refeição.' };
  if (meal.end !== null && !Number.isFinite(meal.end)) return { error: 'Informe o fim da refeição.' };
  if (meal.start > now || (meal.end !== null && meal.end > now)) {
    return { error: 'O horário não pode estar no futuro.' };
  }
  if (meal.end !== null && meal.end < meal.start) {
    if (meal.start - meal.end >= MIN) return { error: 'O fim precisa ser depois do início.' };
    meal.end = meal.start;
  }
  for (const other of meals) {
    if (other.id === meal.id) continue;
    const otherEnd = other.end ?? Infinity;
    const end = meal.end ?? Infinity;
    if (meal.start >= otherEnd || end <= other.start) continue;
    if (otherEnd - meal.start < MIN && end >= otherEnd) meal.start = otherEnd;
    else if (end - other.start < MIN && meal.start <= other.start) meal.end = other.start;
    else return { error: 'Esse horário se sobrepõe a outra refeição registrada.' };
  }
  return { meal };
}

// Jejuns concluídos, atribuídos ao momento em que foram quebrados.
export function gaps(meals) {
  const sorted = sortMeals(meals);
  return sorted.slice(1).map((m, i) => ({
    mealId: m.id,
    from: sorted[i].end,
    to: m.start,
    ms: m.start - sorted[i].end,
  }));
}

export function lastDays(n, now) {
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1 - i)).getTime());
}

const nextDay = (day) => {
  const d = new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};
const wallHour = (ts) => {
  const d = new Date(ts);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};

export function stats(meals, nDays, now) {
  const days = lastDays(nDays, now);
  const inPeriod = gaps(meals).filter((g) => g.to >= days[0]);
  const perDay = days.map((day) => {
    const end = nextDay(day);
    const own = inPeriod.filter((g) => g.to >= day && g.to < end);
    return {
      day,
      count: meals.filter((m) => m.start >= day && m.start < end).length,
      longest: own.length ? Math.max(...own.map((g) => g.ms)) : null,
      segments: sortMeals(meals)
        .filter((m) => m.start < end && (m.end ?? now) >= day)
        .map((m) => {
          const to = m.end ?? now;
          return { from: m.start < day ? 0 : wallHour(m.start), to: to >= end ? 24 : wallHour(to) };
        }),
    };
  });
  const active = perDay.filter((d) => d.count > 0);
  const sum = inPeriod.reduce((t, g) => t + g.ms, 0);
  return {
    perDay,
    gapCount: inPeriod.length,
    average: inPeriod.length ? sum / inPeriod.length : null,
    longest: inPeriod.length ? Math.max(...inPeriod.map((g) => g.ms)) : null,
    short: inPeriod.filter((g) => g.ms < SHORT_GAP).length,
    mealsPerDay: active.length ? active.reduce((t, d) => t + d.count, 0) / active.length : null,
    bins: GAP_BINS.map((bin, i) => ({
      label: bin.label,
      count: inPeriod.filter((g) => g.ms < bin.max && g.ms >= (GAP_BINS[i - 1]?.max ?? 0)).length,
    })),
  };
}

const stamp = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const csvCell = (v) => (/[";\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

// Separador ";" e BOM: é o que o Excel e o Numbers em português abrem direto, com acentos.
export function toCsv(meals) {
  const before = new Map(gaps(meals).map((g) => [g.mealId, g.ms]));
  const rows = sortMeals(meals).map((m) => [
    stamp(m.start),
    m.end === null ? '' : stamp(m.end),
    m.end === null ? '' : String(Math.round((m.end - m.start) / MIN)),
    before.has(m.id) ? String(Math.round(before.get(m.id) / MIN)) : '',
    m.note ?? '',
  ]);
  const header = ['inicio_refeicao', 'fim_refeicao', 'duracao_refeicao_min', 'jejum_anterior_min', 'notas'];
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

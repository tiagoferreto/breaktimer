import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, MIN, checkMeal, finishMeal, formatDuration, gaps, goalTarget, nextClock, startMeal, stats, status, toCsv } from '../js/core.js';

const at = (d, h, m = 0, s = 0) => new Date(2026, 4, d, h, m, s).getTime();
const meal = (id, start, end, note = '') => ({ id, start, end, note });

test('formata durações', () => {
  assert.equal(formatDuration(42 * MIN), '42min');
  assert.equal(formatDuration(3 * HOUR + 5 * MIN), '3h 05min');
  assert.equal(formatDuration(26 * HOUR), '26h');
  assert.equal(formatDuration(-5), '0min');
});

test('alterna entre jejum e refeição', () => {
  let m = startMeal([], at(1, 12), 'a');
  assert.equal(status(m).state, 'eating');
  assert.equal(startMeal(m, at(1, 12, 5), 'b'), m);
  m = finishMeal(m, at(1, 12, 30));
  assert.deepEqual([status(m).state, status(m).since], ['fasting', at(1, 12, 30)]);
  assert.equal(startMeal(m, at(1, 12), 'c')[1].start, at(1, 12, 30));
});

test('valida horários e sobreposição', () => {
  const m = [meal('a', at(1, 12), at(1, 12, 30, 40)), meal('b', at(1, 19), null)];
  const now = at(1, 19, 10);
  const check = (s, e, id = 'x') => checkMeal(m, meal(id, s, e), now);
  assert.match(check(NaN, 1).error, /início/);
  assert.match(check(at(1, 15), at(1, 14)).error, /depois/);
  assert.match(check(at(1, 15), at(1, 20)).error, /futuro/);
  assert.match(check(at(1, 12, 10), at(1, 12, 20)).error, /sobrepõe/);
  assert.match(check(at(1, 11), at(1, 13)).error, /sobrepõe/);
  assert.match(check(at(1, 19, 5), at(1, 19, 8)).error, /sobrepõe/);
  assert.match(check(at(1, 12, 10), null, 'b').error, /sobrepõe/);
  assert.equal(check(at(1, 12, 30), at(1, 13)).meal.start, at(1, 12, 30, 40));
  assert.ok(check(at(1, 15), at(1, 15, 20)).meal);
});

test('estatísticas por período', () => {
  const m = [
    meal('a', at(9, 20), at(9, 21)),
    meal('b', at(10, 9), at(10, 9, 30)),
    meal('c', at(10, 10, 30), at(10, 11)),
    meal('d', at(10, 23, 30), at(11, 0, 30)),
  ];
  assert.deepEqual(gaps(m).map((g) => g.ms / HOUR), [12, 1, 12.5]);
  const st = stats(m, 7, at(11, 8));
  assert.equal(st.perDay.length, 7);
  assert.deepEqual(st.perDay.slice(-3).map((d) => d.count), [1, 3, 0]);
  assert.equal(st.perDay.at(-2).longest, 12.5 * HOUR);
  assert.deepEqual(st.perDay.at(-1).segments, [{ from: 0, to: 0.5 }]);
  assert.deepEqual(st.perDay.at(-2).segments.at(-1), { from: 23.5, to: 24 });
  assert.equal(st.short, 1);
  assert.equal(st.mealsPerDay, 2);
  assert.deepEqual(st.bins.map((b) => b.count), [0, 1, 0, 0, 0, 2]);
  assert.equal(stats([], 7, at(11, 8)).average, null);
});

test('exporta CSV com notas escapadas', () => {
  const csv = toCsv([meal('b', at(1, 16), null), meal('a', at(1, 12), at(1, 12, 30), 'pão; "queijo"\ncafé')]);
  assert.equal(csv, '\uFEFFinicio_refeicao;fim_refeicao;duracao_refeicao_min;jejum_anterior_min;notas;meta_jejum_anterior_min;meta_atingida\r\n' +
    '2026-05-01 12:00:00;2026-05-01 12:30:00;30;;"pão; ""queijo""\ncafé";;\r\n' +
    '2026-05-01 16:00:00;;;210;;;\r\n');
});

test('meta de jejum por duração ou até uma hora', () => {
  const a = { ...meal('a', at(1, 20), at(1, 20, 30)), goal: { type: 'duration', ms: 12 * HOUR } };
  assert.equal(goalTarget(a), at(2, 8, 30));
  assert.equal(goalTarget({ ...a, end: at(1, 21) }), at(2, 9));
  assert.equal(goalTarget({ ...a, goal: { type: 'until', at: at(2, 10) } }), at(2, 10));
  assert.equal(goalTarget({ ...a, goal: undefined }), null);
  assert.equal(goalTarget({ ...a, end: null }), null);
  assert.equal(goalTarget({ ...a, goal: { type: 'until', at: at(1, 10) } }), null);
  assert.equal(nextClock('10:00', at(1, 20)), at(2, 10));
  assert.equal(nextClock('22:00', at(1, 20)), at(1, 22));
  assert.ok(Number.isNaN(nextClock('', at(1, 20))));

  const row = (start) => toCsv([a, meal('b', start, null)]).split('\r\n')[2];
  assert.match(row(at(2, 8, 30)), /;720;;720;sim$/);
  assert.match(row(at(2, 8)), /;690;;720;nao$/);
});

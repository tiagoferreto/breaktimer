// Persistência somente local (localStorage deste aparelho).
export const KEY = 'breaktimer.meals.v1';

const valid = (m) => m && typeof m.id === 'string' && Number.isFinite(m.start) &&
  (m.end === null || Number.isFinite(m.end));

export function load() {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return [];
  try {
    const meals = JSON.parse(raw);
    if (Array.isArray(meals) && meals.every(valid)) return meals;
  } catch { /* tratado abaixo */ }
  // Conteúdo ilegível: guarda uma cópia antes que a próxima gravação o substitua.
  localStorage.setItem(`${KEY}.corrompido.${Date.now()}`, raw);
  return [];
}

export function save(meals) {
  localStorage.setItem(KEY, JSON.stringify(meals));
}

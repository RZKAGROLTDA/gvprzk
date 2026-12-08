/** Prefixos das consultas afetadas quando uma atividade é salva ou finalizada. */
const PREFIXES = ['task', 'my-day', 'weekly-agenda', 'funnel', 'opportunit', 'notification', 'management', 'clients', 'visit'];

export const isTaskRelatedQueryKey = (key: readonly unknown[]): boolean => {
  const head = typeof key[0] === 'string' ? key[0].toLowerCase() : '';
  return PREFIXES.some((p) => head.startsWith(p));
};

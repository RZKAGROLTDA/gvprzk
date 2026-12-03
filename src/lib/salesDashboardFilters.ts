/** Seleção dos filtros da Análise Gerencial, sem regras de autorização. */
export const selectedValues = (value?: string | string[] | null): string[] | null => {
  if (value === undefined || value === null || value === 'all') return null;
  const values = Array.isArray(value) ? value : [value];
  return values.filter(v => !!v && v !== 'all');
};

const normalized = (value?: string | null) => (value ?? '').trim().toLocaleLowerCase('pt-BR');

export const matchesBranch = (actual: string | null | undefined, selected: string[] | null) =>
  selected === null || selected.some(v => normalized(v) === normalized(actual));

export const matchesResponsible = (actual: string | null | undefined, selected: string[] | null) =>
  selected === null || (!!actual && selected.includes(actual));

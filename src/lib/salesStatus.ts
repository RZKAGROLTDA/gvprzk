export type SalesStatusChoice = 'prospect' | 'ganho' | 'parcial' | 'perdido';

/**
 * Campos comerciais resultantes da escolha do vendedor.
 * O último status escolhido sempre prevalece: nenhuma informação
 * incompatível de uma seleção anterior permanece.
 */
export function salesStatusFields(choice: SalesStatusChoice) {
  switch (choice) {
    case 'prospect':
      return { isProspect: true, salesConfirmed: undefined, salesType: undefined, partialSalesValue: 0, prospectNotes: '', prospectNotesJustification: '' };
    case 'ganho':
      return { isProspect: true, salesConfirmed: true, salesType: 'ganho' as const, partialSalesValue: 0, prospectNotes: '', prospectNotesJustification: '' };
    case 'parcial':
      return { isProspect: true, salesConfirmed: true, salesType: 'parcial' as const, prospectNotes: '', prospectNotesJustification: '' };
    case 'perdido':
      return { isProspect: true, salesConfirmed: false, salesType: 'perdido' as const, partialSalesValue: 0 };
  }
}

/** Status da oportunidade a partir da confirmação (fonte oficial) e do tipo. */
export function opportunitySalesType(
  salesConfirmed: boolean | null | undefined,
  salesType: string | null | undefined,
): SalesStatusChoice {
  if (salesConfirmed === false) return 'perdido';
  if (salesConfirmed === true) {
    if (salesType === 'parcial') return 'parcial';
    if (salesType === 'perdido') return 'perdido';
    return 'ganho';
  }
  return 'prospect';
}

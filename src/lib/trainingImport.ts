import { SELLER_FUNCTION_LABELS } from '@/lib/crmSellerFunction';

export const TRAINING_IMPORT_HEADERS = ['Treinamento', 'Horas', 'Obrigatório', 'Conta para meta', 'Tipo de atribuição', 'Atribuição'] as const;

export type TrainingAssignmentType = 'funcao' | 'filial' | 'colaborador';
export interface TrainingImportPayloadRow {
  name: string;
  hours: number;
  mandatory: boolean;
  counts_for_goal: boolean;
  operational_function: string | null;
  filial_id: string | null;
  user_id: string | null;
}
export interface TrainingImportIssue { row: number; message: string }
export interface TrainingImportDirectory {
  filiais: { id: string; nome: string }[];
  employees: { user_id: string; name: string }[];
}

const norm = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ');
const yesNo = (value: unknown): boolean | null => {
  const text = norm(value);
  if (['sim', 's', 'yes', 'true', '1'].includes(text)) return true;
  if (['nao', 'n', 'no', 'false', '0'].includes(text)) return false;
  return null;
};
const hours = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim().replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const assignmentType = (value: unknown): TrainingAssignmentType | null => {
  const text = norm(value);
  if (['funcao', 'cargo'].includes(text)) return 'funcao';
  if (text === 'filial') return 'filial';
  if (['colaborador', 'individual', 'usuario'].includes(text)) return 'colaborador';
  return null;
};

export function parseTrainingImportTable(table: unknown[][], directory: TrainingImportDirectory) {
  const issues: TrainingImportIssue[] = [];
  if (!table.length || JSON.stringify(table[0].map((cell) => String(cell ?? '').trim())) !== JSON.stringify([...TRAINING_IMPORT_HEADERS])) {
    return { rows: [] as TrainingImportPayloadRow[], issues: [{ row: 1, message: `Use o modelo com as colunas: ${TRAINING_IMPORT_HEADERS.join(', ')}.` }] };
  }
  const roleByName = new Map(Object.entries(SELLER_FUNCTION_LABELS).map(([role, label]) => [norm(label), role]));
  Object.entries(SELLER_FUNCTION_LABELS).forEach(([role]) => roleByName.set(norm(role), role));
  const rows: TrainingImportPayloadRow[] = [];
  const seen = new Set<string>();
  const definitions = new Map<string, string>();

  table.slice(1).forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.every((cell) => String(cell ?? '').trim() === '')) return;
    const [rawName, rawHours, rawMandatory, rawCounts, rawType, rawTarget] = cells;
    const name = String(rawName ?? '').trim();
    const duration = hours(rawHours);
    const mandatory = yesNo(rawMandatory);
    const counts = yesNo(rawCounts);
    const type = assignmentType(rawType);
    const targetText = String(rawTarget ?? '').trim();
    const rowIssues: string[] = [];
    if (!name) rowIssues.push('Informe o treinamento');
    if (duration === null) rowIssues.push('Horas deve ser um número maior que zero');
    if (mandatory === null) rowIssues.push('Obrigatório deve ser Sim ou Não');
    if (counts === null) rowIssues.push('Conta para meta deve ser Sim ou Não');
    if (!type) rowIssues.push('Tipo de atribuição deve ser Função, Filial ou Colaborador');
    if (!targetText) rowIssues.push('Informe a atribuição');

    let operationalFunction: string | null = null;
    let filialId: string | null = null;
    let userId: string | null = null;
    if (type && targetText) {
      if (type === 'funcao') {
        operationalFunction = roleByName.get(norm(targetText)) ?? null;
        if (!operationalFunction) rowIssues.push(`Função não reconhecida: ${targetText}`);
      } else if (type === 'filial') {
        const matches = directory.filiais.filter((filial) => norm(filial.nome) === norm(targetText));
        filialId = matches.length === 1 ? matches[0].id : null;
        if (!filialId) rowIssues.push(`Filial não encontrada ou ambígua: ${targetText}`);
      } else {
        const matches = directory.employees.filter((employee) => norm(employee.name) === norm(targetText));
        userId = matches.length === 1 ? matches[0].user_id : null;
        if (!userId) rowIssues.push(`Colaborador não encontrado ou com nome duplicado: ${targetText}`);
      }
    }
    if (rowIssues.length) {
      rowIssues.forEach((message) => issues.push({ row: rowNumber, message }));
      return;
    }
    const definition = JSON.stringify([duration, mandatory, counts]);
    const previous = definitions.get(norm(name));
    if (previous && previous !== definition) {
      issues.push({ row: rowNumber, message: 'O mesmo treinamento aparece com horas ou regras diferentes' });
      return;
    }
    definitions.set(norm(name), definition);
    const key = JSON.stringify([norm(name), type, operationalFunction, filialId, userId]);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ name, hours: duration!, mandatory: mandatory!, counts_for_goal: counts!, operational_function: operationalFunction, filial_id: filialId, user_id: userId });
  });
  return { rows, issues };
}

export async function readTrainingImportFile(file: File, directory: TrainingImportDirectory) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return { rows: [], issues: [{ row: 1, message: 'A planilha está vazia.' }] };
  const table = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '', raw: true });
  return parseTrainingImportTable(table, directory);
}

export async function downloadTrainingImportTemplate() {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([[...TRAINING_IMPORT_HEADERS]]);
  sheet['!cols'] = [{ wch: 48 }, { wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 24 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(workbook, sheet, 'Treinamentos');
  const instructions = XLSX.utils.aoa_to_sheet([
    ['Campo', 'Como preencher'],
    ['Horas', 'Número maior que zero; decimais podem usar vírgula.'],
    ['Obrigatório e Conta para meta', 'Use Sim ou Não.'],
    ['Tipo de atribuição', 'Use Função, Filial ou Colaborador.'],
    ['Atribuição', 'Nome oficial da função, filial ou colaborador, sem códigos.'],
    ['Mais de uma atribuição', 'Repita o treinamento em outra linha com os mesmos dados e a nova atribuição.'],
  ]);
  instructions['!cols'] = [{ wch: 28 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(workbook, instructions, 'Instruções');
  XLSX.writeFile(workbook, 'Modelo_Importacao_Treinamentos.xlsx');
}

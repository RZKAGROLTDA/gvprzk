import { describe, expect, it } from 'vitest';
import { parseTrainingImportTable, TRAINING_IMPORT_HEADERS } from '@/lib/trainingImport';

const directory = { filiais: [{ id: 'f1', nome: 'Mineiros' }], employees: [{ user_id: 'u1', name: 'Ana Souza' }] };
const line = (target = 'Consultor', type = 'Função') => ['Operação Segura', 8, 'Sim', 'Sim', type, target];

describe('Importação da nova base de treinamentos', () => {
  it('aceita atribuição por função sem criar carga horária fixa para a função', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line()], directory);
    expect(result.issues).toEqual([]);
    expect(result.rows[0]).toMatchObject({ name: 'Operação Segura', hours: 8, operational_function: 'consultor', filial_id: null, user_id: null });
  });

  it('aceita RAC, CEP e Televendas como funções operacionais', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line('RAC'), line('CEP'), line('Televendas')], directory);
    expect(result.issues).toEqual([]);
    expect(result.rows.map((row) => row.operational_function)).toEqual(['rac', 'cep', 'televendas']);
  });

  it('resolve filial e colaborador pelos nomes oficiais', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line('Mineiros', 'Filial'), line('Ana Souza', 'Colaborador')], directory);
    expect(result.rows.map((row) => row.filial_id ?? row.user_id)).toEqual(['f1', 'u1']);
  });

  it('remove repetição idêntica da mesma atribuição', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line(), line()], directory);
    expect(result.rows).toHaveLength(1);
  });

  it('bloqueia definições conflitantes do mesmo treinamento', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line(), [...line().slice(0, 1), 10, ...line().slice(2)]], directory);
    expect(result.issues[0].message).toContain('horas ou regras diferentes');
  });

  it('não importa nome de colaborador ambíguo', () => {
    const result = parseTrainingImportTable([[...TRAINING_IMPORT_HEADERS], line('Ana Souza', 'Colaborador')], { filiais: [], employees: [{ user_id: 'u1', name: 'Ana Souza' }, { user_id: 'u2', name: 'Ana Souza' }] });
    expect(result.rows).toEqual([]);
    expect(result.issues[0].message).toContain('duplicado');
  });
});

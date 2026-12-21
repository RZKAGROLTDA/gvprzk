import { checkClientAi } from './check.ts';
const detail = { interactions: [{ id: 'visita-1' }, { id: 'ligacao-1' }, { id: 'checklist-1' }], pops: [{ id: 'pop-1' }], negotiations: [{ id: 'neg-1' }], rac: [{ id: 'rac-1' }], pending: { rac: [{ id: 'rac-2' }], tasks: [], pops_focus: [] } };
const base = { executive: 'Registrado', facts: [{ text: 'Oferta de peças', source_ids: ['visita-1'] }], themes: [], interpretations: [], needs: [], objections: [], recommendations: [], interactions: ['visita-1', 'ligacao-1', 'checklist-1', 'pop-1'].map(id => ({ id, summary: 'Resumo', themes: [] })) };
const run = (o: unknown) => checkClientAi(detail, JSON.stringify(o));
const refused = (o: unknown, part: string) => { const r = run(o); if (r.ok || !r.reason.includes(part)) throw new Error(`Esperava recusa com "${part}", veio ${JSON.stringify(r)}`); };
Deno.test('negociação e oportunidade RAC enviadas são fontes aceitas', () => {
  const r = run({ ...base, facts: [{ text: 'Negociação aberta', source_ids: ['neg-1'] }], needs: [{ text: 'Pneus', source_ids: ['rac-1', 'rac-2'] }], objections: [{ text: 'Preço', source_ids: ['pop-1', 'checklist-1'] }] });
  if (!r.ok) throw new Error(r.reason);
});
Deno.test('fonte que não foi enviada continua recusada, com o motivo exato', () => refused({ ...base, facts: [...base.facts, { text: 'Inventado', source_ids: ['nao-enviado'] }] }, '1 de 2 fatos citam fonte que não foi enviada'));
Deno.test('interação sem resumo é recusada com a contagem', () => refused({ ...base, interactions: base.interactions.slice(1) }, '1 de 4 interações ou POPs ficaram sem resumo'));
Deno.test('negociação não pode ser resumida como interação', () => refused({ ...base, interactions: [...base.interactions, { id: 'neg-1', summary: 'x', themes: [] }] }, 'não constam nos registros enviados'));
Deno.test('interação duplicada é recusada', () => refused({ ...base, interactions: [...base.interactions, base.interactions[0]] }, 'em duplicidade'));
Deno.test('resposta cortada é recusada como JSON inválido', () => { const r = checkClientAi(detail, '{"executive":"x'); if (r.ok || !r.reason.includes('JSON')) throw new Error('Resposta cortada aceita'); });

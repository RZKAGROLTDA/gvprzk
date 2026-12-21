import { clientAiSchema, type ClientAiResult } from '../_shared/clientAi.ts';
type Row = { id?: unknown };
type Detail = { interactions?: Row[]; pops?: Row[]; negotiations?: Row[]; rac?: Row[]; pending?: { rac?: Row[]; pops_focus?: Row[] } };
const idsOf = (...lists: (Row[] | undefined)[]) => new Set(lists.flatMap(l => l ?? []).map(r => r.id).filter((v): v is string => typeof v === 'string'));
// Every interaction and POP execution sent must be summarized exactly once.
export const requiredIds = (d: Detail) => idsOf(d.interactions, d.pops);
// A source is valid only when that record was actually sent to the AI (already limited to the user's authorized scope).
export const sourceIds = (d: Detail) => idsOf(d.interactions, d.pops, d.negotiations, d.rac, d.pending?.rac, d.pending?.pops_focus);
// Returns the saved result, or the exact reason it was refused (counts only, never client content).
export function checkClientAi(detail: Detail, text: string): { ok: true; result: ClientAiResult } | { ok: false; reason: string } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, reason: 'resposta da IA não é um JSON válido' }; }
  const parsed = clientAiSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: `resposta fora do formato (${parsed.error.issues[0]?.path.join('.') || 'raiz'}: ${parsed.error.issues[0]?.message})` };
  const r = parsed.data, required = requiredIds(detail), sources = sourceIds(detail), got = r.interactions.map(i => i.id), unique = new Set(got);
  const unknown = got.filter(id => !required.has(id)).length, missing = [...required].filter(id => !unique.has(id)).length;
  if (unknown) return { ok: false, reason: `${unknown} interação(ões) resumida(s) não constam nos registros enviados` };
  if (unique.size !== got.length) return { ok: false, reason: `${got.length - unique.size} interação(ões) resumida(s) em duplicidade` };
  if (missing) return { ok: false, reason: `${missing} de ${required.size} interações ou POPs ficaram sem resumo` };
  for (const [label, list] of [['fatos', r.facts], ['necessidades', r.needs], ['objeções', r.objections]] as const) {
    const bad = list.filter(f => f.source_ids.some(id => !sources.has(id))).length;
    if (bad) return { ok: false, reason: `${bad} de ${list.length} ${label} citam fonte que não foi enviada à IA` };
  }
  return { ok: true, result: r };
}

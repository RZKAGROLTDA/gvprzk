/** Queue replay must finish this idempotent RPC before removing a RAC activity. */
export async function syncRacActivityLink(
  task: { racOpportunityIds?: string[] },
  taskId: string,
  register: (taskId: string, lines: { id: string; worked: boolean }[]) => Promise<void>,
) {
  const ids = [...new Set(task.racOpportunityIds ?? [])];
  if (ids.length) await register(taskId, ids.map(id => ({ id, worked: true })));
}

export type RacAssignee = { user_id: string; name: string };

export function racTransferArgs(ids: string[], filial: string, user: string) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) throw new Error('Selecione ao menos uma oportunidade.');
  if (!filial) throw new Error('Selecione a filial de destino.');
  return {
    p_ids: uniqueIds,
    p_filial: filial === 'current' ? null : filial,
    p_user: user === 'unassigned' ? null : user,
  };
}

/** Only offer RACs authorized in every branch represented by the selection. */
export function commonRacAssignees(groups: RacAssignee[][]): RacAssignee[] {
  if (!groups.length) return [];
  return groups[0].filter((r, index, first) => first.findIndex(x => x.user_id === r.user_id) === index
    && groups.every(group => group.some(x => x.user_id === r.user_id)));
}
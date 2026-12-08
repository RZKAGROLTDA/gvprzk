import { describe, expect, it } from 'vitest';
import { isTaskRelatedQueryKey } from './taskEditorRefresh';

describe('isTaskRelatedQueryKey', () => {
  it('atualiza pendências do CRM, Meu Dia e notificações após salvar', () => {
    expect(isTaskRelatedQueryKey(['task_followups', 'all'])).toBe(true);
    expect(isTaskRelatedQueryKey(['my-day-summary', 'u'])).toBe(true);
    expect(isTaskRelatedQueryKey(['my-day-team-summary'])).toBe(true);
    expect(isTaskRelatedQueryKey(['notifications-unread'])).toBe(true);
  });
  it('não recarrega dados sem relação com atividades', () => {
    expect(isTaskRelatedQueryKey(['filiais'])).toBe(false);
    expect(isTaskRelatedQueryKey(['training-catalog'])).toBe(false);
  });
});

import { describe, it, expect } from 'vitest';
import type { Announcement } from '@/lib/announcements';
import {
  ANNOUNCEMENTS_SHARE_URL, announcementMatchesAudience, briefDescription, buildShareMessage,
  normalizeDigest, selectForShare, shareRecipients,
} from '@/lib/announcementShare';

const filiais = [{ id: 'q', nome: 'Querência' }, { id: 'm', nome: 'Mineiros' }, { id: 'p', nome: 'Paragominas' }];
const ann = (over: Partial<Announcement>): Announcement => ({
  id: '1', title: 'Título', description: 'Descrição', category: 'geral', image_path: null, attachment_path: null, link_url: null,
  starts_on: '2026-12-01', ends_on: '2026-12-31', target_divisionais: [], target_filial_ids: [], pinned: false, active: true,
  author_global: true, created_by: null, created_at: '2026-12-01', ...over,
});
const all = { categories: null, onlyPinned: false, divisionais: null, filialIds: null };

describe('resumo compartilhado dos comunicados', () => {
  it('reúne tudo em uma mensagem por categoria, com título, descrição breve, vigência e o link no final', () => {
    const text = buildShareMessage([
      ann({ id: '1', title: 'Aviso', category: 'geral' }),
      ann({ id: '2', title: 'Campanha Pneus', category: 'campanha', pinned: true, description: 'Condição\nespecial' }),
    ], { today: '2026-12-16', channel: 'whatsapp', filialNames: {} });
    expect(text.indexOf('CAMPANHA COMERCIAL')).toBeLessThan(text.indexOf('COMUNICADO GERAL'));
    expect(text).toContain('📌 *Campanha Pneus*\nCondição especial\nVigência: 01/12/2026 a 31/12/2026');
    expect(text.endsWith(ANNOUNCEMENTS_SHARE_URL)).toBe(true);
    expect(ANNOUNCEMENTS_SHARE_URL).toBe('https://gvprzk.lovable.app/comunicados');
  });
  it('dentro de cada categoria lista do mais recente para o mais antigo pela publicação', () => {
    const text = buildShareMessage([
      ann({ id: '1', title: 'Fixado antigo', pinned: true, created_at: '2026-12-02T10:00:00Z' }),
      ann({ id: '2', title: 'Mais novo', created_at: '2026-12-14T10:00:00Z', starts_on: '2026-12-01' }),
      ann({ id: '3', title: 'Do meio', created_at: '2026-12-08T10:00:00Z', starts_on: '2026-12-15' }),
    ], { today: '2026-12-16', channel: 'email', filialNames: {} });
    expect(text.indexOf('Mais novo')).toBeLessThan(text.indexOf('Do meio'));
    expect(text.indexOf('Do meio')).toBeLessThan(text.indexOf('Fixado antigo'));
  });

  it('e-mail usa o mesmo conteúdo sem a marcação do WhatsApp; sem itens não gera mensagem', () => {
    const text = buildShareMessage([ann({})], { today: '2026-12-16', channel: 'email', filialNames: {} });
    expect(text).not.toContain('*');
    expect(text).toContain('• Título');
    expect(buildShareMessage([], { today: '2026-12-16', channel: 'whatsapp', filialNames: {} })).toBe('');
  });
  it('filtra por categoria e por somente destaques', () => {
    const list = [ann({ id: '1', category: 'campanha', pinned: true }), ann({ id: '2', category: 'processo' })];
    expect(selectForShare(list, { ...all, categories: ['processo'] }, filiais).map((a) => a.id)).toEqual(['2']);
    expect(selectForShare(list, { ...all, onlyPinned: true }, filiais).map((a) => a.id)).toEqual(['1']);
    expect(selectForShare(list, { ...all, categories: [] }, filiais)).toEqual([]);
  });
  it('respeita o público: comunicado restrito não entra no resumo de outra filial ou divisional', () => {
    const soQuerencia = ann({ target_filial_ids: ['q'] });
    const soGO = ann({ target_divisionais: ['GO'] });
    expect(announcementMatchesAudience(soQuerencia, { divisionais: null, filialIds: ['m'] }, filiais)).toBe(false);
    expect(announcementMatchesAudience(soQuerencia, { divisionais: ['MT'], filialIds: null }, filiais)).toBe(true);
    expect(announcementMatchesAudience(soQuerencia, { divisionais: ['PA'], filialIds: null }, filiais)).toBe(false);
    expect(announcementMatchesAudience(soGO, { divisionais: null, filialIds: ['m'] }, filiais)).toBe(true);
    expect(announcementMatchesAudience(soGO, { divisionais: null, filialIds: ['q'] }, filiais)).toBe(false);
    expect(announcementMatchesAudience(ann({}), { divisionais: ['PA'], filialIds: ['p'] }, filiais)).toBe(true);
  });
  it('informa o público do comunicado restrito na mensagem', () => {
    const text = buildShareMessage([ann({ target_filial_ids: ['q'] })], { today: '2026-12-16', channel: 'whatsapp', filialNames: { q: 'Querência' } });
    expect(text).toContain('Público: Querência');
  });
  it('descrição breve corta em palavra inteira', () => {
    const brief = briefDescription(`${'palavra '.repeat(40)}`, 50);
    expect(brief.length).toBeLessThanOrEqual(51);
    expect(brief.endsWith('palavra…')).toBe(true);
    expect(briefDescription('  curta \n texto ')).toBe('curta texto');
  });
  it('destinatários seguem filial, divisional, cargo e pessoa escolhidos', () => {
    const people = [
      { id: 'a', name: 'Ana', filial_id: 'q', role: 'consultant' },
      { id: 'b', name: 'Bia', filial_id: 'm', role: 'rac' },
      { id: 'c', name: 'Caio', filial_id: null, role: 'supervisor' },
    ];
    const none = { divisionais: null, filialIds: null, functions: null, userIds: null };
    expect(shareRecipients(people, none, filiais)).toHaveLength(3);
    expect(shareRecipients(people, { ...none, filialIds: ['q'] }, filiais).map((p) => p.id)).toEqual(['a']);
    expect(shareRecipients(people, { ...none, divisionais: ['GO'] }, filiais).map((p) => p.id)).toEqual(['b']);
    expect(shareRecipients(people, { ...none, functions: ['rac'] }, filiais).map((p) => p.id)).toEqual(['b']);
    expect(shareRecipients(people, { ...none, userIds: [] }, filiais)).toEqual([]);
  });
  it('envio semanal por e-mail nunca fica ativado', () => {
    const cfg = normalizeDigest({ enabled: true, dow: 5, time: '17:30', recipients: { divisionals: ['MT'], divisional_filial_ids: [], filial_ids: [], functions: [], user_ids: [] } }, filiais);
    expect(cfg.enabled).toBe(false);
    expect(cfg).toMatchObject({ dow: 5, time: '17:30' });
    expect(cfg.recipients.divisional_filial_ids).toEqual(['q']);
    expect(normalizeDigest({ dow: 9, time: 'x' }, filiais)).toMatchObject({ dow: 1, time: '08:00' });
  });
});

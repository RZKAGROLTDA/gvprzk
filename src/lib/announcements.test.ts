import { describe, expect, it } from 'vitest';
import {
  ANNOUNCEMENT_PANEL_LIMIT,
  announcementFilePath,
  announcementStatus,
  canDeleteAnnouncement,
  canEditAnnouncement,
  canManageAnnouncements,
  muralAnnouncements,
  sortByPublication,
  validateAnnouncement,
  validateAnnouncementFile,
  type Announcement,
  type AnnouncementForm,
} from './announcements';

const base: Announcement = {
  id: 'a', title: 't', description: '', category: 'geral', image_path: null, attachment_path: null, link_url: null,
  starts_on: '2026-12-10', ends_on: '2026-12-20', target_divisionais: [], target_filial_ids: [],
  pinned: false, active: true, author_global: true, created_by: null, created_at: '2026-12-10T10:00:00Z',
};
const today = '2026-12-15';

describe('vigência', () => {
  it('classifica vigente, agendado, vencido e desativado', () => {
    expect(announcementStatus(base, today)).toBe('vigente');
    expect(announcementStatus({ ...base, starts_on: '2026-12-16' }, today)).toBe('agendado');
    expect(announcementStatus({ ...base, ends_on: '2026-12-14' }, today)).toBe('vencido');
    expect(announcementStatus({ ...base, active: false }, today)).toBe('inativo');
    expect(announcementStatus({ ...base, starts_on: today, ends_on: today }, today)).toBe('vigente');
  });

  it('mural mostra só vigentes, fixados primeiro e depois os mais recentes', () => {
    const list = [
      { ...base, id: 'antigo', created_at: '2026-12-01T10:00:00Z' },
      { ...base, id: 'vencido', ends_on: '2026-12-14', pinned: true },
      { ...base, id: 'recente', created_at: '2026-12-14T10:00:00Z' },
      { ...base, id: 'fixado', created_at: '2026-12-02T10:00:00Z', pinned: true },
      { ...base, id: 'inativo', active: false },
    ];
    expect(muralAnnouncements(list, today).map((a) => a.id)).toEqual(['fixado', 'recente', 'antigo']);
  });

  it('ordena pela data original de publicação, não pela vigência nem pela edição', () => {
    const list = [
      { ...base, id: 'publicado-05', created_at: '2026-12-05T09:00:00Z', starts_on: '2026-12-15' },
      { ...base, id: 'publicado-12', created_at: '2026-12-12T09:00:00+00:00', starts_on: '2026-12-01', active: false },
      { ...base, id: 'publicado-08', created_at: '2026-12-08T09:00:00Z', ends_on: '2026-12-09' },
      { ...base, id: 'fixado-03', created_at: '2026-12-03T09:00:00Z', pinned: true },
      { ...base, id: 'fixado-10', created_at: '2026-12-10T09:00:00Z', pinned: true },
    ];
    // Gerenciamento: qualquer situação, mais recente primeiro.
    expect(sortByPublication(list).map((a) => a.id)).toEqual(['publicado-12', 'fixado-10', 'publicado-08', 'publicado-05', 'fixado-03']);
    // Mural: fixados no topo, também do mais recente para o mais antigo.
    expect(muralAnnouncements(list, today).map((a) => a.id)).toEqual(['fixado-10', 'fixado-03', 'publicado-05']);
  });

  it('painel apresenta até três, priorizando destaques', () => {
    const list = ['1', '2', '3', '4'].map((id) => ({ ...base, id, created_at: `2026-12-1${id}T10:00:00Z` }));
    list[0].pinned = true;
    const shown = muralAnnouncements(list, today).slice(0, ANNOUNCEMENT_PANEL_LIMIT);
    expect(shown).toHaveLength(3);
    expect(shown[0].id).toBe('1');
  });
});

describe('permissões na tela', () => {
  const admin = { isGlobal: true, isSupervisor: false };
  const supervisor = { isGlobal: false, isSupervisor: true };
  const consultor = { isGlobal: false, isSupervisor: false };

  it('somente administrador exclui', () => {
    expect(canDeleteAnnouncement({ isAdmin: true })).toBe(true);
    expect(canDeleteAnnouncement({ isAdmin: false })).toBe(false);
  });

  it('somente administrador, gerente e supervisor gerenciam', () => {
    expect(canManageAnnouncements(admin)).toBe(true);
    expect(canManageAnnouncements(supervisor)).toBe(true);
    expect(canManageAnnouncements(consultor)).toBe(false);
  });

  it('supervisor não edita comunicado de administrador ou gerente', () => {
    expect(canEditAnnouncement({ author_global: true }, supervisor)).toBe(false);
    expect(canEditAnnouncement({ author_global: false }, supervisor)).toBe(true);
    expect(canEditAnnouncement({ author_global: true }, admin)).toBe(true);
    expect(canEditAnnouncement({ author_global: false }, consultor)).toBe(false);
  });
});

describe('formulário', () => {
  const form: AnnouncementForm = {
    title: 'Campanha', description: '', category: 'campanha', starts_on: '2026-12-15', ends_on: '2026-12-20',
    link_url: '', target_divisionais: [], target_filial_ids: [], pinned: false,
  };
  const admin = { isGlobal: true, isSupervisor: false, allowedFilialIds: [] };
  const sup = { isGlobal: false, isSupervisor: true, allowedFilialIds: ['f1', 'f2'] };

  it('recusa término anterior ao início, título vazio e link inválido', () => {
    expect(validateAnnouncement(form, admin)).toBeNull();
    expect(validateAnnouncement({ ...form, ends_on: '2026-12-14' }, admin)).toMatch(/término/);
    expect(validateAnnouncement({ ...form, title: '  ' }, admin)).toMatch(/título/);
    expect(validateAnnouncement({ ...form, link_url: 'javascript:alert(1)' }, admin)).toMatch(/link/);
  });

  it('supervisor precisa escolher somente filiais da sua abrangência', () => {
    expect(validateAnnouncement(form, sup)).toMatch(/pelo menos uma/);
    expect(validateAnnouncement({ ...form, target_filial_ids: ['f1', 'x'] }, sup)).toMatch(/abrangência/);
    expect(validateAnnouncement({ ...form, target_divisionais: ['MT'], target_filial_ids: ['f1'] }, sup)).toMatch(/divisionais/);
    expect(validateAnnouncement({ ...form, target_filial_ids: ['f1', 'f2'] }, sup)).toBeNull();
  });
});

describe('arquivos', () => {
  it('aceita só imagem JPG/PNG/WEBP e PDF de até 10 MB', () => {
    expect(validateAnnouncementFile({ type: 'image/png', size: 1000 }, 'image')).toBeNull();
    expect(validateAnnouncementFile({ type: 'application/pdf', size: 1000 }, 'pdf')).toBeNull();
    expect(validateAnnouncementFile({ type: 'application/pdf', size: 1000 }, 'image')).toMatch(/imagem/);
    expect(validateAnnouncementFile({ type: 'image/png', size: 1000 }, 'pdf')).toMatch(/PDF/);
    expect(validateAnnouncementFile({ type: 'image/png', size: 11 * 1024 * 1024 }, 'image')).toMatch(/10 MB/);
  });

  it('arquivo fica na pasta do próprio comunicado e a substituição gera caminho novo', () => {
    const p1 = announcementFilePath('id-1', 'image/png', 'u1');
    const p2 = announcementFilePath('id-1', 'image/png', 'u2');
    expect(p1).toBe('id-1/u1.png');
    expect(p2).not.toBe(p1);
    expect(announcementFilePath('id-2', 'application/pdf', 'u1').startsWith('id-2/')).toBe(true);
  });
});

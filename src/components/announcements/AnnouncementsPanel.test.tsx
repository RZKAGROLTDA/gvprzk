import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
const m = vi.hoisted(() => ({ roles: { isAdmin: false, isManager: true, isSupervisor: false }, rows: [] as any[] }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => m.roles }));
vi.mock('@/hooks/useUserFiliais', () => ({ useUserFiliais: () => ({ filialIds: ['f1'] }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useAnnouncements', () => ({
  useAnnouncements: () => ({ data: m.rows, isLoading: false, isError: false }),
  useAnnouncementFileUrl: () => ({ data: null }),
  useAnnouncementDivisionais: () => ({ data: [] }),
  useSaveAnnouncement: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetAnnouncementActive: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
import { AnnouncementsPanel } from './AnnouncementsPanel';
const row = (id: string) => ({ id, title: `Comunicado ${id}`, description: 'Descrição', category: 'geral', starts_on:'2020-01-01', ends_on:'2099-12-31', active:true, pinned:false, created_at:'2026-12-15', author_global:true, target_divisionais:[], target_filial_ids:['f1'] });
beforeEach(() => { cleanup(); localStorage.clear(); m.roles = { isAdmin:false, isManager:true, isSupervisor:false }; m.rows=['1','2','3','4'].map(row); });
describe('página Comunicados e Destaques', () => {
  it('mostra todos os vigentes, com os destaques no topo', () => {
    m.rows[3].pinned=true;
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    const cards = screen.getAllByRole('button',{name:/Comunicado \d/});
    expect(cards).toHaveLength(4);
    expect(cards[0].textContent).toContain('Comunicado 4');
    expect(screen.getByRole('region',{name:'Destaques'}).textContent).toContain('Comunicado 4');
    fireEvent.click(cards[1]);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
  it('sem comunicados vigentes mostra a mensagem, inclusive para usuário comum', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    m.rows=[{...row('1'), ends_on:'2020-01-02'}];
    render(<AnnouncementsPanel filiais={[]} />);
    expect(screen.getByText('Nenhum comunicado disponível no momento')).toBeTruthy();
    expect(screen.queryByRole('button',{name:/Comunicado 1/})).toBeNull();
  });
  it('usuário comum não tem botão de gestão', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    render(<AnnouncementsPanel filiais={[]} />);
    expect(screen.queryByRole('button',{name:'Gerenciar'})).toBeNull();
    expect(screen.getAllByRole('button',{name:/Comunicado \d/})).toHaveLength(4);
  });
  it('supervisor não recebe edição/desativação de comunicado da administração', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:true};
    m.rows=[row('1')];
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    fireEvent.click(screen.getByRole('button',{name:'Gerenciar'}));
    expect(screen.getByRole('button',{name:'Novo comunicado'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Editar'})).toBeNull();
    expect(screen.queryByRole('button',{name:'Desativar'})).toBeNull();
  });
});

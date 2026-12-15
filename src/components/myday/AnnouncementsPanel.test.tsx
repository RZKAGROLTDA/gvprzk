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
describe('painel dentro do Meu Dia', () => {
  it('mostra até três, expande o mural completo e recolhe o painel', () => {
    m.rows[3].pinned=true;
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    expect(screen.getByRole('button',{name:/Comunicado 4/})).toBeTruthy();
    expect(screen.queryByRole('button',{name:/Comunicado 3/})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Ver todos'}));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toContain('Comunicado 3');
    fireEvent.click(screen.getByRole('button',{name:'Close'}));
    fireEvent.click(screen.getByRole('button',{name:'Recolher ou expandir comunicados'}));
    expect(screen.queryByRole('button',{name:/Comunicado 4/})).toBeNull();
    expect(localStorage.getItem('gvps:comunicados-recolhido')).toBe('1');
  });
  it('usuário comum não tem botão de gestão', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    render(<AnnouncementsPanel filiais={[]} />);
    expect(screen.queryByRole('button',{name:'Gerenciar'})).toBeNull();
    expect(screen.getByRole('button',{name:'Ver todos'})).toBeTruthy();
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

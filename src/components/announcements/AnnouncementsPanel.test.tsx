import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
const m = vi.hoisted(() => ({ del: vi.fn(), roles: { isAdmin: false, isManager: true, isSupervisor: false }, rows: [] as any[] }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => m.roles }));
vi.mock('@/hooks/useUserFiliais', () => ({ useUserFiliais: () => ({ filialIds: ['f1'] }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useAnnouncements', () => ({
  useAnnouncements: () => ({ data: m.rows, isLoading: false, isError: false }),
  useAnnouncementFileUrl: () => ({ data: null }),
  useAnnouncementDivisionais: () => ({ data: [] }),
  useSaveAnnouncement: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetAnnouncementActive: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteAnnouncement: () => ({ mutateAsync: m.del, isPending: false }),
}));
vi.mock('@/hooks/useFilteredConsultants', () => ({ useFilteredConsultants: () => ({ consultants: [], isLoading: false }) }));
import { MemoryRouter } from 'react-router-dom';
import { AnnouncementsPanel as Panel } from './AnnouncementsPanel';
const AnnouncementsPanel = (props: React.ComponentProps<typeof Panel>) => <MemoryRouter><Panel {...props} /></MemoryRouter>;
const row = (id: string) => ({ id, title: `Comunicado ${id}`, description: 'Descrição', category: 'geral', starts_on:'2020-01-01', ends_on:'2099-12-31', active:true, pinned:false, created_at:`2026-12-1${5 - Number(id)}T10:00:00Z`, author_global:true, target_divisionais:[], target_filial_ids:['f1'] });
beforeEach(() => { cleanup(); m.del.mockReset(); m.del.mockResolvedValue(undefined); localStorage.clear(); m.roles = { isAdmin:false, isManager:true, isSupervisor:false }; m.rows=['1','2','3','4'].map(row); });
describe('página Comunicados e Destaques', () => {
  it('mostra todos os vigentes, com os destaques no topo e os demais por categoria', () => {
    m.rows[3].pinned=true;
    m.rows[2].category='campanha';
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    const cards = screen.getAllByRole('article');
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Comunicado 4','Comunicado 3','Comunicado 1','Comunicado 2']);
    expect(screen.getByRole('region',{name:'Destaques'}).textContent).toContain('Comunicado 4');
    expect(screen.getByRole('region',{name:'Campanha Comercial'}).textContent).toContain('Comunicado 3');
    expect(cards[0].textContent).toContain('Descrição');
    expect(cards[0].textContent).toContain('Vigência: 01/01/2020 a 31/12/2099');
  });
  it('compartilhar resumo fica no cabeçalho para qualquer usuário e monta a mensagem com o link', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    fireEvent.click(screen.getByRole('button',{name:'Compartilhar resumo'}));
    const text = (screen.getByLabelText(/^Mensagem/) as HTMLTextAreaElement).value;
    expect(text).toContain('*Comunicado 1*');
    expect(text.endsWith('https://gvprzk.lovable.app/comunicados')).toBe(true);
    expect(screen.getByRole('link',{name:/Compartilhar no WhatsApp/}).getAttribute('href')).toContain('https://wa.me/?text=');
  });
  it('sem comunicados vigentes mostra a mensagem, inclusive para usuário comum', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    m.rows=[{...row('1'), ends_on:'2020-01-02'}];
    render(<AnnouncementsPanel filiais={[]} />);
    expect(screen.getByText('Nenhum comunicado disponível no momento')).toBeTruthy();
    expect(screen.queryByRole('article')).toBeNull();
  });
  it('usuário comum não tem botão de gestão', () => {
    m.roles={isAdmin:false,isManager:false,isSupervisor:false};
    render(<AnnouncementsPanel filiais={[]} />);
    expect(screen.queryByRole('button',{name:'Gerenciar'})).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(4);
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
  it('excluir aparece só para administrador, pede confirmação com o título e preserva Editar/Desativar', async () => {
    m.roles={isAdmin:false,isManager:true,isSupervisor:false};
    m.rows=[row('1')];
    const view = render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    fireEvent.click(screen.getByRole('button',{name:'Gerenciar'}));
    expect(screen.getByRole('button',{name:'Editar'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Excluir Comunicado 1'})).toBeNull();
    view.unmount();

    m.roles={isAdmin:true,isManager:false,isSupervisor:false};
    m.rows=[row('1'), {...row('2'), active:false}, {...row('3'), ends_on:'2020-01-02'}];
    render(<AnnouncementsPanel filiais={[{id:'f1',nome:'Filial 1'}]} />);
    fireEvent.click(screen.getByRole('button',{name:'Gerenciar'}));
    expect(screen.getAllByRole('button',{name:/^Excluir Comunicado/})).toHaveLength(3);
    expect(screen.getAllByRole('button',{name:'Editar'})).toHaveLength(3);
    expect(screen.getByRole('button',{name:'Reativar'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Excluir Comunicado 2'}));
    expect(screen.getByRole('alertdialog').textContent).toContain('Comunicado 2');
    expect(m.del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Excluir'}));
    expect(m.del).toHaveBeenCalledWith('2');
  });
});

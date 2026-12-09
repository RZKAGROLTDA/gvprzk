import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CreateTask from './CreateTask';
import RacPipelineDemo from './RacPipelineDemo';
import { VisitScheduleForm } from '@/components/crm/VisitScheduleForm';

const spies = vi.hoisted(() => ({ create: vi.fn(), offline: vi.fn(), queue: vi.fn(), upsert: vi.fn() }));
vi.mock('@/hooks/useTasksOptimized', () => ({ useTasksOptimized: () => ({ createTask: spies.create }), useFiliais: () => ({ data: [{ id: 'branch', nome: 'Canarana' }] }) }));
vi.mock('@/hooks/useOffline', () => ({ useOffline: () => ({ isOnline: true, saveTaskOffline: spies.offline, addToSyncQueue: spies.queue, syncQueue: [] }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: { name: 'RAC teste', filial_id: 'branch', filial_nome: 'Canarana' } }) }));
vi.mock('@/hooks/useCreationFilial', () => ({ useCreationFilial: () => ({ id: 'branch', nome: 'Canarana' }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ rawRoles: ['rac'], isLoading: false }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user', email: 'test@example.invalid' } }) }));
vi.mock('@/hooks/useFilteredConsultants', () => ({ useFilteredConsultants: () => ({ consultants: [] }) }));
vi.mock('@/hooks/useVisitSchedules', () => ({ useClientSearch: () => ({ data: [], isFetching: false }), useUpsertVisitSchedule: () => ({ mutateAsync: spies.upsert }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: async () => ({ data: [{ filial_id: 'f1', filial_nome: 'Canarana', divisional: 'MT' }, { filial_id: 'f2', filial_nome: 'Água Boa', divisional: 'MT' }], error: null }), from: () => ({ select: () => ({ order: async () => ({ data: [{ id: 'branch', nome: 'Canarana' }], error: null }) }) }) } }));

function mount(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
}

beforeEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Formulários existentes na demonstração RAC', () => {
  it('busca por código restringe a carteira ao cliente correspondente e não grava dados', async () => {
    mount(<RacPipelineDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carteira' }));
    await screen.findAllByRole('button', { name: 'Abrir cliente' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente' }), { target: { value: '59055' } });
    expect(screen.getAllByRole('button', { name: 'Abrir cliente' })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '59055 — Fazenda Exemplo B' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '50466 — Fazenda Exemplo A' })).toBeNull();
    expect(spies.create).not.toHaveBeenCalled();
  });
  it('busca por nome ignora maiúsculas e não mantém clientes fora do filtro', async () => {
    mount(<RacPipelineDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carteira' }));
    await screen.findAllByRole('button', { name: 'Abrir cliente' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'EXEMPLO A' } });
    expect(screen.getAllByRole('button', { name: 'Abrir cliente' })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '50466 — Fazenda Exemplo A' })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'inexistente' } });
    expect(screen.queryByRole('button', { name: 'Abrir cliente' })).toBeNull();
  });
  it('carteira registra ligação, agenda e realiza uma visita para duas oportunidades sem gravar dados reais', async () => {
    mount(<RacPipelineDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carteira' }));
    await screen.findAllByRole('button', { name: 'Abrir cliente' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir cliente' })[0]);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar ligação' }));
    fireEvent.submit(screen.getByRole('button', { name: 'Simular registro' }).closest('form') as HTMLFormElement);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Início' }), { button: 0, ctrlKey: false });
    expect(Number(screen.getByLabelText('Visitas realizadas').textContent)).toBe(0);
    expect(Number(screen.getByLabelText('Ligações realizadas').textContent)).toBe(1);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Carteira' }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Agendar visita' }));
    fireEvent.submit(screen.getByRole('button', { name: 'Simular agendamento' }).closest('form') as HTMLFormElement);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Início' }), { button: 0, ctrlKey: false });
    expect(Number(screen.getByLabelText('Visitas realizadas').textContent)).toBe(0);
    expect(Number(screen.getByLabelText('Visitas programadas').textContent)).toBe(1);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Carteira' }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole('button', { name: 'Realizar visita' }));
    fireEvent.submit(screen.getByRole('button', { name: 'Simular registro' }).closest('form') as HTMLFormElement);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Início' }), { button: 0, ctrlKey: false });
    expect(Number(screen.getByLabelText('Visitas realizadas').textContent)).toBe(1);
    expect(Number(screen.getByLabelText('Visitas programadas').textContent)).toBe(0);
    expect(spies.create).not.toHaveBeenCalled(); expect(spies.upsert).not.toHaveBeenCalled();
  });
  it('ligação preserva preenchimento e salva apenas na simulação, sem fila offline', () => {
    const save = vi.fn();
    mount(<CreateTask taskType="call" demonstration={{ initial: { client: 'Fazenda A', clientCode: '50466', filial: 'Canarana', filialAtendida: 'Canarana', observations: 'S680 | DEMO-001 | CHK-1' }, content: null, onSave: save, onClose: vi.fn() }} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Simular registro' }).closest('form') as HTMLFormElement);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ clientCode: '50466', filial: 'Canarana', taskType: 'ligacao', observations: 'S680 | DEMO-001 | CHK-1' }));
    expect(spies.create).not.toHaveBeenCalled(); expect(spies.offline).not.toHaveBeenCalled(); expect(spies.queue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Salvar Rascunho/ }));
    expect(spies.create).not.toHaveBeenCalled();
  });
  it('visita preserva referências de várias máquinas sem criar atividades reais', () => {
    const save = vi.fn();
    mount(<CreateTask taskType="field-visit" demonstration={{ initial: { client: 'Fazenda A', clientCode: '50466', filial: 'Canarana', observations: 'S680 | DEMO-001 | CHK-1\nS780 | DEMO-002 | POP-2' }, content: null, onSave: save, onClose: vi.fn() }} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Simular registro' }).closest('form') as HTMLFormElement);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ taskType: 'prospection', observations: 'S680 | DEMO-001 | CHK-1\nS780 | DEMO-002 | POP-2' }));
    expect(spies.create).not.toHaveBeenCalled();
  });
  it('programação mantém cliente e referências sem gravar na agenda real', () => {
    const save = vi.fn();
    mount(<VisitScheduleForm open onOpenChange={vi.fn()} demonstration={{ initial: { client_code: '50466', client_name: 'Fazenda A', filial: 'Canarana', observation: 'CHK-1 | POP-2' }, content: null, onSave: save }} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Simular agendamento' }).closest('form') as HTMLFormElement);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ client_code: '50466', filial: 'Canarana', observation: 'CHK-1 | POP-2', status: 'planejado' }));
    expect(spies.upsert).not.toHaveBeenCalled();
  });
});

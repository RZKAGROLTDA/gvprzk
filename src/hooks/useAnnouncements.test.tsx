import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const m = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), upload: vi.fn(), signed: vi.fn(), from: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: m.from, storage: { from: () => ({ upload: m.upload, createSignedUrl: m.signed }) },
} }));
import { useSaveAnnouncement } from './useAnnouncements';
const form = { title: 'Título', description: 'Texto', category: 'geral' as const, starts_on: '2026-12-15', ends_on: '2026-12-20', link_url: '', target_divisionais: [], target_filial_ids: [], pinned: true };
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient({defaultOptions:{ mutations:{retry:false} }})}>{children}</QueryClientProvider>;
beforeEach(() => {
  vi.clearAllMocks();
  m.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: 'ann-1' }, error: null }) }) });
  m.update.mockReturnValue({ eq: () => ({ select: async () => ({ data: [{ id: 'ann-1' }], error: null }), then: (resolve: (v: unknown) => void) => resolve({ error: null }) }) });
  m.from.mockReturnValue({ insert: m.insert, update: m.update });
  m.upload.mockResolvedValue({ error: null });
});
describe('salvamento e anexos privados', () => {
  it('cria antes do upload e vincula imagem/PDF somente na pasta do comunicado', async () => {
    const { result } = renderHook(() => useSaveAnnouncement(), { wrapper });
    await act(async () => { await result.current.mutateAsync({form, image:new File(['x'],'i.png',{type:'image/png'}),attachment:new File(['p'],'a.pdf',{type:'application/pdf'})}); });
    expect(m.insert).toHaveBeenCalledTimes(1);
    expect(m.upload).toHaveBeenCalledTimes(2);
    const paths = m.upload.mock.calls.map(c => c[0]);
    expect(paths[0]).toMatch(/^ann-1\/.+\.png$/);
    expect(paths[1]).toMatch(/^ann-1\/.+\.pdf$/);
    expect(m.update).toHaveBeenLastCalledWith({image_path:paths[0],attachment_path:paths[1]});
    expect(m.insert.mock.invocationCallOrder[0]).toBeLessThan(m.upload.mock.invocationCallOrder[0]);
  });
  it('substitui por novos caminhos sem sobrescrever nem reutilizar arquivos de outro comunicado', async () => {
    const { result } = renderHook(() => useSaveAnnouncement(), { wrapper });
    const input={id:'ann-2',form,image:new File(['x'],'i.png',{type:'image/png'}),attachment:new File(['p'],'a.pdf',{type:'application/pdf'})};
    await act(async () => { await result.current.mutateAsync(input); await result.current.mutateAsync(input); });
    expect(m.insert).not.toHaveBeenCalled();
    const paths=m.upload.mock.calls.map(c=>c[0]);
    expect(new Set(paths).size).toBe(4);
    expect(paths.every(p=>p.startsWith('ann-2/'))).toBe(true);
    expect(m.upload.mock.calls.every(c=>c[2].upsert===false)).toBe(true);
  });
  it('falha no upload mantém o mesmo comunicado para nova tentativa, sem duplicá-lo', async () => {
    const { result } = renderHook(() => useSaveAnnouncement(), { wrapper });
    const input={form,image:new File(['x'],'i.png',{type:'image/png'})};
    m.upload.mockResolvedValueOnce({error:new Error('Falha de envio')});
    await act(async () => { await expect(result.current.mutateAsync(input)).rejects.toThrow('Falha de envio'); });
    await act(async () => { await result.current.mutateAsync(input); });
    expect(m.insert).toHaveBeenCalledTimes(1);
    expect(m.upload.mock.calls.every(c=>c[0].startsWith('ann-1/'))).toBe(true);
  });
});

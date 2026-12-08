import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogTitle, DialogHeader } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { notificationRpc, type NotificationRecord } from '@/lib/notifications';
import { notificationHeadline, reportFromPayload } from '@/lib/commercialReport';
import { CommercialReportView } from '@/components/myday/CommercialReportView';

export function NotificationBell() {
  const { user } = useAuth(); const navigate = useNavigate(); const cache = useQueryClient(); const { toast } = useToast();
  const [open, setOpen] = useState(false); const [selected, setSelected] = useState<NotificationRecord | null>(null);
  const unread = useQuery({ queryKey: ['notification-count', user?.id], queryFn: () => notificationRpc<number>('notifications_unread_count'), enabled: !!user, staleTime: 5 * 60000, refetchOnWindowFocus: false });
  const list = useQuery({ queryKey: ['notifications', user?.id], queryFn: () => notificationRpc<NotificationRecord[]>('notifications_list'), enabled: !!user && open, staleTime: 5 * 60000, refetchOnWindowFocus: false });
  const mark = async (id?: string) => {
    try { await notificationRpc('notifications_mark_read', { p_ids: id ? [id] : null, p_all: !id }); await Promise.all([cache.invalidateQueries({ queryKey: ['notifications'] }), cache.invalidateQueries({ queryKey: ['notification-count'] })]); }
    catch { toast({ title: 'Não foi possível marcar como lida', variant: 'destructive' }); }
  };
  return <>
    <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button variant="ghost" size="icon" className="relative h-8 w-8 sm:h-10 sm:w-10" aria-label="Notificações" title="Notificações"><Bell className="h-5 w-5" />{!!unread.data && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-[10px] text-destructive-foreground">{unread.data > 99 ? '99+' : unread.data}</span>}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-24px))] p-0">
        <div className="flex items-center justify-between border-b p-3"><h2 className="font-semibold">Notificações</h2><Button variant="ghost" size="icon" title="Marcar todas como lidas" aria-label="Marcar todas como lidas" disabled={!unread.data} onClick={() => void mark()}><CheckCheck className="h-4 w-4" /></Button></div>
        <div className="max-h-96 overflow-y-auto">{list.isLoading ? <p className="p-4 text-sm text-muted-foreground">Carregando…</p> : list.isError ? <p className="p-4 text-sm text-destructive">Não foi possível carregar as notificações.</p> : !list.data?.length ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma notificação.</p> : list.data.map((n) => {
          const report = reportFromPayload(n.payload, new Date(n.created_at)); const headline = notificationHeadline(n.kind, report);
          return <div key={n.id} className={`border-b p-3 ${n.read_at ? '' : 'bg-accent/50'}`}>
            <div className="flex items-start gap-2"><Button variant="ghost" className="h-auto min-w-0 flex-1 flex-col items-start whitespace-normal p-0 text-left" onClick={() => { setSelected(n); setOpen(false); if (!n.read_at) void mark(n.id); }}><span className="text-sm font-semibold">{headline.title}{n.is_test && ' · teste'}</span><span className="mt-1 text-xs font-normal text-muted-foreground">{headline.body}</span></Button>{!n.read_at && <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" title="Marcar como lida" aria-label="Marcar como lida" onClick={() => void mark(n.id)}><Check className="h-3 w-3" /></Button>}</div>
            <Button variant="link" size="sm" className="mt-1 h-6 p-0 text-xs" onClick={() => { setOpen(false); navigate(n.link); }}>Abrir painel<ArrowUpRight className="ml-1 h-3 w-3" /></Button>
          </div>;
        })}</div>
      </PopoverContent>
    </Popover>
    <Dialog open={!!selected} onOpenChange={(o) => { if (!o) setSelected(null); }}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{selected?.title}</DialogTitle></DialogHeader>{selected && <CommercialReportView report={reportFromPayload(selected.payload, new Date(selected.created_at))} />}<Button onClick={() => { if (selected) navigate(selected.link); setSelected(null); }}>Abrir Meu Dia<ArrowUpRight className="ml-2 h-4 w-4" /></Button></DialogContent></Dialog>
  </>;
}

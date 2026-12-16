import React from 'react';
import { Megaphone, Pin, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useUserRole } from '@/hooks/useUserRole';
import { useUserFiliais } from '@/hooks/useUserFiliais';
import { useAnnouncements, useDeleteAnnouncement, useSetAnnouncementActive } from '@/hooks/useAnnouncements';
import { AnnouncementMuralCard } from '@/components/announcements/AnnouncementMuralCard';
import { AnnouncementsManageDialog, type ManageView } from '@/components/announcements/AnnouncementsManageDialog';
import { AnnouncementsShareDialog } from '@/components/announcements/AnnouncementsShareDialog';
import {
  CATEGORY_LABELS,
  canDeleteAnnouncement,
  canManageAnnouncements,
  groupByCategory,
  muralAnnouncements,
  type Announcement,
} from '@/lib/announcements';
import { formatDateToLocal } from '@/lib/utils';

interface Props {
  filiais: { id: string; nome: string }[];
}

export const AnnouncementsPanel: React.FC<Props> = ({ filiais }) => {
  const { toast } = useToast();
  const { isAdmin, isManager, isSupervisor } = useUserRole();
  const { filialIds } = useUserFiliais();
  const { data: all = [], isLoading, isError } = useAnnouncements();
  const setActive = useSetAnnouncementActive();
  const remove = useDeleteAnnouncement();
  const [view, setView] = React.useState<ManageView | null>(null);
  const [zoom, setZoom] = React.useState<{ url: string; title: string } | null>(null);

  const today = formatDateToLocal(new Date());
  const manager = { isGlobal: !!(isAdmin || isManager), isSupervisor: !!isSupervisor };
  const canManage = canManageAnnouncements(manager);
  const mural = React.useMemo(() => muralAnnouncements(all, today), [all, today]);
  const pinned = mural.filter((a) => a.pinned);
  const groups = groupByCategory(mural.filter((a) => !a.pinned));
  const filialNames = React.useMemo(() => Object.fromEntries(filiais.map((f) => [f.id, f.nome])), [filiais]);
  const filialOptions = manager.isGlobal ? filiais : filiais.filter((f) => filialIds.includes(f.id));

  const toggleActive = async (item: Announcement) => {
    try {
      await setActive.mutateAsync({ id: item.id, active: !item.active });
      toast({ title: item.active ? 'Comunicado desativado' : 'Comunicado reativado' });
    } catch (err) {
      toast({ title: 'Não foi possível alterar o comunicado', description: (err as Error).message, variant: 'destructive' });
    }
  };

  const deleteItem = async (item: Announcement) => {
    try {
      await remove.mutateAsync(item.id);
      toast({ title: 'Comunicado excluído' });
    } catch (err) {
      toast({ title: 'Não foi possível excluir o comunicado', description: (err as Error).message, variant: 'destructive' });
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
            <Megaphone className="h-7 w-7 shrink-0 text-primary" /> Comunicados e Destaques
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <AnnouncementsShareDialog
              mural={mural}
              today={today}
              filiais={filiais}
              filialOptions={filialOptions}
              filialNames={filialNames}
              isGlobal={manager.isGlobal}
              canManage={canManage}
              isAdmin={!!isAdmin}
              disabled={isLoading || mural.length === 0}
            />
            {canManage && (
              <Button variant="ghost" size="sm" onClick={() => setView({ mode: 'manage' })}>
                <Settings2 className="mr-1.5 h-4 w-4" /> Gerenciar
              </Button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16" role="status" aria-label="Carregando comunicados">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
          </div>
        ) : isError ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            Não foi possível carregar os comunicados. Verifique a conexão e tente novamente.
          </Card>
        ) : mural.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">Nenhum comunicado disponível no momento</Card>
        ) : (
          <>
            {pinned.length > 0 && (
              <section aria-label="Destaques" className="space-y-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <Pin className="h-5 w-5 text-primary" /> Destaques
                </h2>
                <div className="grid gap-5">
                  {pinned.map((item) => <AnnouncementMuralCard key={item.id} item={item} featured onZoom={setZoom} />)}
                </div>
              </section>
            )}
            {groups.map((group) => (
              <section key={group.category} aria-label={CATEGORY_LABELS[group.category]} className="space-y-3">
                <h2 className="flex items-baseline gap-2 border-b pb-2 text-lg font-semibold">
                  {CATEGORY_LABELS[group.category]}
                  <span className="text-sm font-normal text-muted-foreground">{group.items.length}</span>
                </h2>
                <div className={group.items.length === 1 ? 'grid gap-5' : 'grid items-start gap-5 xl:grid-cols-2'}>
                  {group.items.map((item) => (
                    <AnnouncementMuralCard key={item.id} item={item} featured={group.items.length === 1} onZoom={setZoom} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>

      <AnnouncementsManageDialog
        view={view}
        onViewChange={setView}
        all={all}
        today={today}
        manager={manager}
        filialIds={filialIds}
        filialOptions={filialOptions}
        filialNames={filialNames}
        togglePending={setActive.isPending}
        onToggleActive={(item) => void toggleActive(item)}
        canDelete={canDeleteAnnouncement({ isAdmin: !!isAdmin })}
        deletePending={remove.isPending}
        onDelete={deleteItem}
        onZoom={setZoom}
      />

      <Dialog open={!!zoom} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent className="w-auto max-w-[96vw] gap-2 p-2 sm:p-3">
          <DialogTitle className="pr-8 text-base">{zoom?.title}</DialogTitle>
          <DialogDescription className="sr-only">Imagem ampliada do comunicado</DialogDescription>
          {zoom && <img src={zoom.url} alt={zoom.title} className="mx-auto h-auto max-h-[84vh] w-auto max-w-full object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
};

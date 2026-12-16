import React from 'react';
import { Pin, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AnnouncementFormView } from '@/components/announcements/AnnouncementForm';
import { AnnouncementImage, AnnouncementMaterials } from '@/components/announcements/AnnouncementMuralCard';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  STATUS_LABELS,
  announcementStatus,
  audienceLabel,
  canEditAnnouncement,
  sortByPublication,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementManager,
  type AnnouncementStatus,
} from '@/lib/announcements';
import { cn, formatDateDisplay } from '@/lib/utils';

export type ManageView =
  | { mode: 'manage' }
  | { mode: 'detail'; item: Announcement }
  | { mode: 'form'; item: Announcement | null };

const Detail: React.FC<{ item: Announcement; onZoom: (image: { url: string; title: string }) => void }> = ({ item, onZoom }) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-1.5">
      {item.pinned && <Badge className="gap-1"><Pin className="h-3 w-3" /> Destaque</Badge>}
      <Badge variant="secondary">{CATEGORY_LABELS[item.category]}</Badge>
      <span className="text-sm text-muted-foreground">
        {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)}
      </span>
    </div>
    <AnnouncementImage path={item.image_path} title={item.title} onZoom={onZoom} className="w-full rounded-md" imgClassName="max-h-[28rem]" />
    {item.description && <p className="whitespace-pre-wrap break-words text-sm sm:text-base">{item.description}</p>}
    <AnnouncementMaterials item={item} />
  </div>
);

interface Props {
  view: ManageView | null;
  onViewChange: (view: ManageView | null) => void;
  all: Announcement[];
  today: string;
  manager: AnnouncementManager;
  filialIds: string[];
  filialOptions: { id: string; nome: string }[];
  filialNames: Record<string, string>;
  togglePending: boolean;
  onToggleActive: (item: Announcement) => void;
  /** Somente administrador; ausente para os demais. */
  canDelete: boolean;
  deletePending: boolean;
  onDelete: (item: Announcement) => Promise<void>;
  onZoom: (image: { url: string; title: string }) => void;
}

/** Painel de gerenciamento: janela ampla, sem rolagem horizontal, com as ações sempre visíveis. */
export const AnnouncementsManageDialog: React.FC<Props> = ({
  view, onViewChange, all, today, manager, filialIds, filialOptions, filialNames, togglePending, onToggleActive, canDelete, deletePending, onDelete, onZoom,
}) => {
  const [toDelete, setToDelete] = React.useState<Announcement | null>(null);
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState<AnnouncementStatus | 'all'>('all');
  const [category, setCategory] = React.useState<AnnouncementCategory | 'all'>('all');

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByPublication(all).filter((a) =>
      (status === 'all' || announcementStatus(a, today) === status)
      && (category === 'all' || a.category === category)
      && (!q || a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)));
  }, [all, search, status, category, today]);

  const title =
    view?.mode === 'manage' ? 'Gerenciar comunicados'
    : view?.mode === 'form' ? (view.item ? 'Editar comunicado' : 'Novo comunicado')
    : view?.mode === 'detail' ? view.item.title : '';

  return (
    <Dialog open={!!view} onOpenChange={(o) => !o && onViewChange(null)}>
      <DialogContent
        className={cn(
          'flex max-h-[94vh] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0',
          view?.mode === 'detail' ? 'max-w-3xl' : 'h-[94vh] max-w-[90rem]',
        )}
      >
        <DialogHeader className="space-y-3 border-b px-4 py-4 pr-12 sm:px-6">
          <DialogTitle className="break-words text-left">{title}</DialogTitle>
          <DialogDescription className="sr-only">Comunicados e Destaques da Semana</DialogDescription>
          {view?.mode === 'manage' && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_15rem_auto]">
              <div className="relative">
                <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                <Input aria-label="Pesquisar comunicados" placeholder="Pesquisar por título ou descrição" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
              </div>
              <Select value={status} onValueChange={(v) => setStatus(v as AnnouncementStatus | 'all')}>
                <SelectTrigger aria-label="Situação"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as situações</SelectItem>
                  {(Object.keys(STATUS_LABELS) as AnnouncementStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={category} onValueChange={(v) => setCategory(v as AnnouncementCategory | 'all')}>
                <SelectTrigger aria-label="Categoria"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as categorias</SelectItem>
                  {CATEGORY_ORDER.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button onClick={() => onViewChange({ mode: 'form', item: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Novo comunicado
              </Button>
            </div>
          )}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6">
          {view?.mode === 'detail' && (
            <div className="space-y-4">
              <Detail item={view.item} onZoom={onZoom} />
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => onViewChange({ mode: 'manage' })}>Voltar</Button>
              </div>
            </div>
          )}

          {view?.mode === 'manage' && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {all.length === 0 ? 'Nenhum comunicado cadastrado.' : `${rows.length} de ${all.length} comunicados`}
              </p>
              <ul className="space-y-2">
                {rows.map((item) => {
                  const itemStatus = announcementStatus(item, today);
                  const editable = canEditAnnouncement(item, manager) && (manager.isGlobal || (item.target_divisionais.length === 0 && item.target_filial_ids.length > 0 && item.target_filial_ids.every((id) => filialIds.includes(id))));
                  return (
                    <li key={item.id} className="grid gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                      <button type="button" className="min-w-0 space-y-1 text-left" onClick={() => onViewChange({ mode: 'detail', item })}>
                        <p className="break-words font-medium">{item.pinned && <Pin className="mr-1 inline h-3.5 w-3.5 text-primary" />}{item.title}</p>
                        <p className="break-words text-sm text-muted-foreground">
                          {CATEGORY_LABELS[item.category]} · {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)}
                        </p>
                        <p className="break-words text-sm text-muted-foreground">Público: {audienceLabel(item, filialNames)}</p>
                      </button>
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        <Badge variant={itemStatus === 'vigente' ? 'default' : 'outline'}>{STATUS_LABELS[itemStatus]}</Badge>
                        {editable && (
                          <>
                            <Button variant="outline" size="sm" onClick={() => onViewChange({ mode: 'form', item })}>Editar</Button>
                            <Button variant={item.active ? 'outline' : 'default'} size="sm" disabled={togglePending} onClick={() => onToggleActive(item)}>
                              {item.active ? 'Desativar' : 'Reativar'}
                            </Button>
                          </>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            aria-label={`Excluir ${item.title}`} title="Excluir" disabled={deletePending}
                            onClick={() => setToDelete(item)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {view?.mode === 'form' && (
            <AnnouncementFormView
              key={view.item?.id ?? 'novo'}
              item={view.item}
              today={today}
              isGlobal={manager.isGlobal}
              isSupervisor={manager.isSupervisor}
              filialOptions={filialOptions}
              allowedFilialIds={filialIds}
              onDone={() => onViewChange({ mode: 'manage' })}
            />
          )}
        </div>
      </DialogContent>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && !deletePending && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir comunicado?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              O comunicado <strong className="text-foreground">“{toDelete?.title}”</strong> deixará de aparecer no mural, no gerenciamento e no resumo de compartilhamento para todos os usuários.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletePending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deletePending}
              onClick={(e) => {
                e.preventDefault();
                if (toDelete) void onDelete(toDelete).then(() => setToDelete(null));
              }}
            >
              {deletePending ? 'Excluindo…' : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
};

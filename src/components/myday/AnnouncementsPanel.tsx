import React from 'react';
import { ChevronDown, ExternalLink, FileText, Megaphone, Pin, Plus, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useToast } from '@/hooks/use-toast';
import { useUserRole } from '@/hooks/useUserRole';
import { useUserFiliais } from '@/hooks/useUserFiliais';
import {
  useAnnouncementDivisionais,
  useAnnouncementFileUrl,
  useAnnouncements,
  useSaveAnnouncement,
  useSetAnnouncementActive,
} from '@/hooks/useAnnouncements';
import {
  ANNOUNCEMENT_PANEL_LIMIT,
  CATEGORY_LABELS,
  STATUS_LABELS,
  announcementStatus,
  audienceLabel,
  canEditAnnouncement,
  canManageAnnouncements,
  muralAnnouncements,
  sortAnnouncements,
  validateAnnouncement,
  validateAnnouncementFile,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementForm,
} from '@/lib/announcements';
import { formatDateDisplay, formatDateToLocal } from '@/lib/utils';

const COLLAPSE_KEY = 'gvps:comunicados-recolhido';

type View =
  | { mode: 'all' }
  | { mode: 'manage' }
  | { mode: 'detail'; item: Announcement; back: 'all' | 'manage' | null }
  | { mode: 'form'; item: Announcement | null };

interface Props {
  filiais: { id: string; nome: string }[];
}

const Thumb: React.FC<{ path: string | null; className?: string }> = ({ path, className }) => {
  const { data: url } = useAnnouncementFileUrl(path);
  if (!path || !url) return null;
  return <img src={url} alt="" loading="lazy" className={className} />;
};

const AnnouncementCard: React.FC<{ item: Announcement; onOpen: () => void }> = ({ item, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="flex w-full items-stretch gap-3 overflow-hidden rounded-md border bg-card p-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {item.image_path && <Thumb path={item.image_path} className="h-16 w-16 shrink-0 rounded object-cover" />}
    <div className="min-w-0 flex-1 space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {item.pinned && (
          <Badge className="gap-1 px-1.5 py-0 text-[10px]">
            <Pin className="h-3 w-3" /> Destaque
          </Badge>
        )}
        <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">{CATEGORY_LABELS[item.category]}</Badge>
      </div>
      <p className="truncate text-sm font-semibold">{item.title}</p>
      {item.description && <p className="line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}
      <p className="text-[11px] text-muted-foreground">Até {formatDateDisplay(item.ends_on)}</p>
    </div>
  </button>
);

const Detail: React.FC<{ item: Announcement }> = ({ item }) => {
  const attachment = useAnnouncementFileUrl(item.attachment_path);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {item.pinned && <Badge className="gap-1"><Pin className="h-3 w-3" /> Destaque</Badge>}
        <Badge variant="secondary">{CATEGORY_LABELS[item.category]}</Badge>
        <span className="text-xs text-muted-foreground">
          {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)}
        </span>
      </div>
      <Thumb path={item.image_path} className="max-h-72 w-full rounded-md object-contain bg-muted" />
      {item.description && <p className="whitespace-pre-wrap text-sm">{item.description}</p>}
      <div className="flex flex-wrap gap-2">
        {item.attachment_path && (
          <Button asChild variant="outline" size="sm" disabled={!attachment.data}>
            <a href={attachment.data ?? undefined} target="_blank" rel="noopener noreferrer">
              <FileText className="mr-2 h-4 w-4" /> {attachment.isError ? 'Anexo indisponível' : 'Abrir PDF'}
            </a>
          </Button>
        )}
        {item.link_url && (
          <Button asChild variant="outline" size="sm">
            <a href={item.link_url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" /> Abrir link
            </a>
          </Button>
        )}
      </div>
    </div>
  );
};

const emptyForm = (today: string): AnnouncementForm => ({
  title: '', description: '', category: 'geral', starts_on: today, ends_on: today,
  link_url: '', target_divisionais: [], target_filial_ids: [], pinned: false,
});

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

const FormView: React.FC<{
  item: Announcement | null;
  today: string;
  isGlobal: boolean;
  isSupervisor: boolean;
  filialOptions: { id: string; nome: string }[];
  allowedFilialIds: string[];
  onDone: () => void;
}> = ({ item, today, isGlobal, isSupervisor, filialOptions, allowedFilialIds, onDone }) => {
  const { toast } = useToast();
  const save = useSaveAnnouncement();
  const { data: divisionais = [] } = useAnnouncementDivisionais(isGlobal);
  const [form, setForm] = React.useState<AnnouncementForm>(() =>
    item
      ? {
          title: item.title, description: item.description, category: item.category,
          starts_on: item.starts_on, ends_on: item.ends_on, link_url: item.link_url ?? '',
          target_divisionais: item.target_divisionais, target_filial_ids: item.target_filial_ids, pinned: item.pinned,
        }
      : emptyForm(today),
  );
  const [image, setImage] = React.useState<File | null>(null);
  const [attachment, setAttachment] = React.useState<File | null>(null);
  const set = <K extends keyof AnnouncementForm>(key: K, value: AnnouncementForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const pickFile = (kind: 'image' | 'pdf', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    const problem = file ? validateAnnouncementFile(file, kind) : null;
    if (problem) {
      toast({ title: problem, variant: 'destructive' });
      e.target.value = '';
      return;
    }
    if (kind === 'image') setImage(file); else setAttachment(file);
  };

  const submit = async () => {
    const problem = validateAnnouncement(form, { isGlobal, isSupervisor, allowedFilialIds });
    if (problem) return toast({ title: problem, variant: 'destructive' });
    try {
      await save.mutateAsync({ id: item?.id, form, image, attachment });
      toast({ title: item ? 'Comunicado atualizado' : 'Comunicado publicado' });
      onDone();
    } catch (err) {
      const message = (err as { message?: string })?.message ?? '';
      toast({
        title: 'Não foi possível salvar o comunicado',
        description: /row-level security|permission/i.test(message)
          ? 'O público escolhido está fora da sua abrangência.'
          : message || 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const everyone = form.target_divisionais.length === 0 && form.target_filial_ids.length === 0;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="ann-title">Título</Label>
        <Input id="ann-title" value={form.title} maxLength={140} onChange={(e) => set('title', e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ann-desc">Descrição</Label>
        <Textarea id="ann-desc" rows={4} value={form.description} maxLength={4000} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Categoria</Label>
          <Select value={form.category} onValueChange={(v) => set('category', v as AnnouncementCategory)}>
            <SelectTrigger aria-label="Categoria"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(CATEGORY_LABELS) as AnnouncementCategory[]).map((c) => (
                <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ann-start">Início</Label>
          <Input id="ann-start" type="date" value={form.starts_on} onChange={(e) => set('starts_on', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ann-end">Término</Label>
          <Input id="ann-end" type="date" value={form.ends_on} min={form.starts_on} onChange={(e) => set('ends_on', e.target.value)} />
        </div>
      </div>

      <div className="space-y-2 rounded-md border p-3">
        <p className="text-sm font-medium">
          Público{' '}
          <span className="font-normal text-muted-foreground">
            {everyone ? (isGlobal ? '— todos os usuários' : '— escolha as filiais') : ''}
          </span>
        </p>
        {isGlobal && divisionais.length > 0 && (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Divisionais</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {divisionais.map((d) => (
                <label key={d} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={form.target_divisionais.includes(d)} onCheckedChange={() => set('target_divisionais', toggle(form.target_divisionais, d))} />
                  {d}
                </label>
              ))}
            </div>
          </div>
        )}
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Filiais</p>
          <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
            {filialOptions.map((f) => (
              <label key={f.id} className="flex items-center gap-1.5 text-sm">
                <Checkbox checked={form.target_filial_ids.includes(f.id)} onCheckedChange={() => set('target_filial_ids', toggle(form.target_filial_ids, f.id))} />
                <span className="truncate">{f.nome}</span>
              </label>
            ))}
          </div>
        </div>
        {isGlobal && <p className="text-xs text-muted-foreground">Sem nenhuma divisional ou filial marcada, o comunicado vale para todos.</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="ann-image">Imagem (opcional){item?.image_path ? ' — enviar outra substitui a atual' : ''}</Label>
          <Input id="ann-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickFile('image', e)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ann-pdf">PDF (opcional){item?.attachment_path ? ' — enviar outro substitui o atual' : ''}</Label>
          <Input id="ann-pdf" type="file" accept="application/pdf" onChange={(e) => pickFile('pdf', e)} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ann-link">Link (opcional)</Label>
        <Input id="ann-link" type="url" placeholder="https://" value={form.link_url} onChange={(e) => set('link_url', e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={form.pinned} onCheckedChange={(v) => set('pinned', v)} />
        Fixar como destaque
      </label>

      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={onDone} disabled={save.isPending}>Cancelar</Button>
        <Button onClick={() => void submit()} disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : item ? 'Salvar alterações' : 'Publicar'}
        </Button>
      </DialogFooter>
    </div>
  );
};

export const AnnouncementsPanel: React.FC<Props> = ({ filiais }) => {
  const { toast } = useToast();
  const { isAdmin, isManager, isSupervisor } = useUserRole();
  const { filialIds } = useUserFiliais();
  const { data: all = [], isLoading, isError } = useAnnouncements();
  const setActive = useSetAnnouncementActive();
  const [open, setOpen] = React.useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) !== '1'; } catch { return true; }
  });
  const [view, setView] = React.useState<View | null>(null);

  const today = formatDateToLocal(new Date());
  const manager = { isGlobal: !!(isAdmin || isManager), isSupervisor: !!isSupervisor };
  const canManage = canManageAnnouncements(manager);
  const mural = React.useMemo(() => muralAnnouncements(all, today), [all, today]);
  const shown = mural.slice(0, ANNOUNCEMENT_PANEL_LIMIT);
  const filialNames = React.useMemo(() => Object.fromEntries(filiais.map((f) => [f.id, f.nome])), [filiais]);
  const filialOptions = manager.isGlobal ? filiais : filiais.filter((f) => filialIds.includes(f.id));

  const changeOpen = (value: boolean) => {
    setOpen(value);
    try { localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1'); } catch { /* preferência visual apenas */ }
  };

  const toggleActive = async (item: Announcement) => {
    try {
      await setActive.mutateAsync({ id: item.id, active: !item.active });
      toast({ title: item.active ? 'Comunicado desativado' : 'Comunicado reativado' });
    } catch (err) {
      toast({ title: 'Não foi possível alterar o comunicado', description: (err as Error).message, variant: 'destructive' });
    }
  };

  // Sem comunicados e sem permissão de gestão: nada a mostrar, o Meu Dia fica como sempre.
  if (isLoading || isError || (mural.length === 0 && !canManage)) return null;

  const title =
    view?.mode === 'all' ? 'Comunicados e Destaques'
    : view?.mode === 'manage' ? 'Gerenciar comunicados'
    : view?.mode === 'form' ? (view.item ? 'Editar comunicado' : 'Novo comunicado')
    : view?.mode === 'detail' ? view.item.title : '';

  return (
    <>
      <Collapsible open={open} onOpenChange={changeOpen}>
        <Card className="p-3">
          <div className="flex flex-wrap items-center gap-2">
            <CollapsibleTrigger asChild>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label="Recolher ou expandir comunicados">
                <Megaphone className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate text-sm font-semibold">Comunicados e Destaques</span>
                <Badge variant="secondary" className="shrink-0">{mural.length}</Badge>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
            </CollapsibleTrigger>
            <div className="flex shrink-0 items-center gap-1">
              {mural.length > 0 && (
                <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setView({ mode: 'all' })}>Ver todos</Button>
              )}
              {canManage && (
                <Button variant="outline" size="sm" className="h-8 px-2" onClick={() => setView({ mode: 'manage' })}>
                  <Settings2 className="mr-1.5 h-4 w-4" /> Gerenciar
                </Button>
              )}
            </div>
          </div>
          {!open && shown[0] && (
            <p className="mt-1 truncate text-xs text-muted-foreground">{shown[0].pinned ? 'Destaque: ' : ''}{shown[0].title}</p>
          )}
          <CollapsibleContent>
            {shown.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">Nenhum comunicado vigente.</p>
            ) : (
              <div className="mt-3 grid gap-2 md:grid-cols-3">
                {shown.map((item) => (
                  <AnnouncementCard key={item.id} item={item} onOpen={() => setView({ mode: 'detail', item, back: null })} />
                ))}
              </div>
            )}
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only">Comunicados e Destaques da Semana</DialogDescription>
          </DialogHeader>

          {view?.mode === 'all' && (
            <div className="grid gap-2 sm:grid-cols-2">
              {mural.map((item) => (
                <AnnouncementCard key={item.id} item={item} onOpen={() => setView({ mode: 'detail', item, back: 'all' })} />
              ))}
            </div>
          )}

          {view?.mode === 'detail' && (
            <>
              <Detail item={view.item} />
              {view.back && (
                <DialogFooter>
                  <Button variant="outline" onClick={() => setView({ mode: view.back as 'all' | 'manage' })}>Voltar</Button>
                </DialogFooter>
              )}
            </>
          )}

          {view?.mode === 'manage' && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <Button size="sm" onClick={() => setView({ mode: 'form', item: null })}>
                  <Plus className="mr-1.5 h-4 w-4" /> Novo comunicado
                </Button>
              </div>
              {all.length === 0 && <p className="text-sm text-muted-foreground">Nenhum comunicado cadastrado.</p>}
              {sortAnnouncements(all).map((item) => {
                const status = announcementStatus(item, today);
                const editable = canEditAnnouncement(item, manager) && (manager.isGlobal || (item.target_divisionais.length === 0 && item.target_filial_ids.length > 0 && item.target_filial_ids.every((id) => filialIds.includes(id))));
                return (
                  <div key={item.id} className="flex flex-col gap-2 rounded-md border p-2.5 sm:flex-row sm:items-center">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setView({ mode: 'detail', item, back: 'manage' })}>
                      <p className="truncate text-sm font-medium">{item.pinned && <Pin className="mr-1 inline h-3 w-3" />}{item.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {CATEGORY_LABELS[item.category]} · {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)} · {audienceLabel(item, filialNames)}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant={status === 'vigente' ? 'default' : 'outline'}>{STATUS_LABELS[status]}</Badge>
                      {editable && (
                        <>
                          <Button variant="outline" size="sm" className="h-8 px-2" onClick={() => setView({ mode: 'form', item })}>Editar</Button>
                          <Button variant="ghost" size="sm" className="h-8 px-2" disabled={setActive.isPending} onClick={() => void toggleActive(item)}>
                            {item.active ? 'Desativar' : 'Reativar'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {view?.mode === 'form' && (
            <FormView
              key={view.item?.id ?? 'novo'}
              item={view.item}
              today={today}
              isGlobal={manager.isGlobal}
              isSupervisor={manager.isSupervisor}
              filialOptions={filialOptions}
              allowedFilialIds={filialIds}
              onDone={() => setView({ mode: 'manage' })}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

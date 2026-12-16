import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAnnouncementDivisionais, useSaveAnnouncement } from '@/hooks/useAnnouncements';
import {
  CATEGORY_LABELS,
  validateAnnouncement,
  validateAnnouncementFile,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementForm as AnnouncementFormValues,
} from '@/lib/announcements';

type AnnouncementForm = AnnouncementFormValues;

const emptyForm = (today: string): AnnouncementForm => ({
  title: '', description: '', category: 'geral', starts_on: today, ends_on: today,
  link_url: '', target_divisionais: [], target_filial_ids: [], pinned: false,
});

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

export const AnnouncementFormView: React.FC<{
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
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="ann-title">Título</Label>
            <Input id="ann-title" value={form.title} maxLength={140} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ann-desc">Descrição</Label>
            <Textarea id="ann-desc" rows={9} value={form.description} maxLength={4000} onChange={(e) => set('description', e.target.value)} />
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
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.pinned} onCheckedChange={(v) => set('pinned', v)} />
            Fixar como destaque
          </label>
        </div>

        <div className="space-y-3">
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
              <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {filialOptions.map((f) => (
                  <label key={f.id} className="flex min-w-0 items-center gap-1.5 text-sm">
                    <Checkbox checked={form.target_filial_ids.includes(f.id)} onCheckedChange={() => set('target_filial_ids', toggle(form.target_filial_ids, f.id))} />
                    <span className="truncate">{f.nome}</span>
                  </label>
                ))}
              </div>
            </div>
            {isGlobal && <p className="text-xs text-muted-foreground">Sem nenhuma divisional ou filial marcada, o comunicado vale para todos.</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="ann-image">Imagem (opcional){item?.image_path ? ' — enviar outra substitui a atual' : ''}</Label>
            <Input id="ann-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickFile('image', e)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ann-pdf">PDF (opcional){item?.attachment_path ? ' — enviar outro substitui o atual' : ''}</Label>
            <Input id="ann-pdf" type="file" accept="application/pdf" onChange={(e) => pickFile('pdf', e)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ann-link">Link (opcional)</Label>
            <Input id="ann-link" type="url" placeholder="https://" value={form.link_url} onChange={(e) => set('link_url', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:-mx-6 sm:px-6">
        <Button variant="outline" onClick={onDone} disabled={save.isPending}>Cancelar</Button>
        <Button onClick={() => void submit()} disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : item ? 'Salvar alterações' : 'Publicar'}
        </Button>
      </div>
    </div>
  );
};

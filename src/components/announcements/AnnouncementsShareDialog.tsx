import React from 'react';
import { Link } from 'react-router-dom';
import { Copy, Mail, MessageCircle, RotateCcw, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { useToast } from '@/hooks/use-toast';
import { useFilteredConsultants } from '@/hooks/useFilteredConsultants';
import { CATEGORY_LABELS, CATEGORY_ORDER, type Announcement, type AnnouncementCategory } from '@/lib/announcements';
import { buildShareMessage, selectForShare, shareEmailSubject, shareRecipients, type ShareChannel } from '@/lib/announcementShare';
import { whatsAppUrl } from '@/lib/commercialReport';
import { CRM_DIVISIONAIS, divisionalOfFilial } from '@/lib/crmDivisional';
import { SELLER_FUNCTION_LABELS } from '@/lib/crmSellerFunction';

interface Props {
  mural: Announcement[];
  today: string;
  filiais: { id: string; nome: string }[];
  filialOptions: { id: string; nome: string }[];
  filialNames: Record<string, string>;
  isGlobal: boolean;
  canManage: boolean;
  isAdmin: boolean;
}

/** Marcação completa = todos (sem filtro). */
const orAll = <T extends string>(selected: T[], options: { value: T }[]): T[] | null =>
  selected.length === options.length ? null : selected;

const ShareContent: React.FC<Props> = ({ mural, today, filiais, filialOptions, filialNames, isGlobal, canManage, isAdmin }) => {
  const { toast } = useToast();
  const { consultants } = useFilteredConsultants(null);

  const categoryOptions = CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }));
  const divisionalOptions = React.useMemo(() => {
    const own = new Set(filialOptions.map((f) => divisionalOfFilial(f.nome)));
    return CRM_DIVISIONAIS.filter((d) => isGlobal || own.has(d)).map((d) => ({ value: d as string, label: d as string }));
  }, [filialOptions, isGlobal]);
  const filialChoices = React.useMemo(() => filialOptions.map((f) => ({ value: f.id, label: f.nome })), [filialOptions]);
  const functionOptions = Object.entries(SELLER_FUNCTION_LABELS).map(([value, label]) => ({ value, label }));
  const peopleOptions = React.useMemo(() => consultants.map((c) => ({ value: c.id as string, label: c.name as string })), [consultants]);

  const [categories, setCategories] = React.useState<AnnouncementCategory[]>(CATEGORY_ORDER);
  const [onlyPinned, setOnlyPinned] = React.useState(false);
  const [divisionais, setDivisionais] = React.useState<string[]>(() => divisionalOptions.map((o) => o.value));
  const [filialIds, setFilialIds] = React.useState<string[]>(() => filialChoices.map((o) => o.value));
  const [functions, setFunctions] = React.useState<string[]>(() => functionOptions.map((o) => o.value));
  const [userIds, setUserIds] = React.useState<string[] | null>(null); // null = todos, até o usuário escolher
  const [channel, setChannel] = React.useState<ShareChannel>('whatsapp');
  const [edited, setEdited] = React.useState<Partial<Record<ShareChannel, string>>>({});
  const [subject, setSubject] = React.useState(() => shareEmailSubject(today));

  const audience = { divisionais: orAll(divisionais, divisionalOptions), filialIds: orAll(filialIds, filialChoices) };
  const items = selectForShare(mural, { categories: orAll(categories, categoryOptions), onlyPinned, ...audience }, filiais);
  const automatic = buildShareMessage(items, { today, channel, filialNames });
  const text = edited[channel] ?? automatic;
  const recipients = shareRecipients(consultants, {
    ...audience, functions: orAll(functions, functionOptions), userIds: userIds === null ? null : orAll(userIds, peopleOptions),
  }, filiais);
  const ready = text.trim().length > 0;

  const copy = async () => {
    try { await navigator.clipboard.writeText(channel === 'email' ? `${subject}\n\n${text}` : text); toast({ title: 'Mensagem copiada' }); }
    catch { toast({ title: 'Não foi possível copiar', variant: 'destructive' }); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="space-y-4">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Conteúdo</h3>
          <MultiCheckFilter label="Categorias" allLabel="Todas as categorias" options={categoryOptions} selected={categories} onChange={(v) => setCategories(v as AnnouncementCategory[])} />
          <div className="flex items-center gap-2">
            <Switch id="share-pinned" checked={onlyPinned} onCheckedChange={setOnlyPinned} />
            <Label htmlFor="share-pinned">Somente os destaques</Label>
          </div>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Público</h3>
          {divisionalOptions.length > 1 && <MultiCheckFilter label="Divisionais" allLabel="Todas as divisionais" options={divisionalOptions} selected={divisionais} onChange={setDivisionais} />}
          {filialChoices.length > 1 && <MultiCheckFilter label="Filiais" allLabel="Todas as filiais" options={filialChoices} searchable selected={filialIds} onChange={setFilialIds} />}
          {canManage && (
            <>
              <MultiCheckFilter label="Cargos" allLabel="Todos os cargos" options={functionOptions} selected={functions} onChange={setFunctions} />
              <MultiCheckFilter label="Destinatários" allLabel="Todos os destinatários" options={peopleOptions} searchable selected={userIds ?? peopleOptions.map((o) => o.value)} onChange={setUserIds} />
              <p className="text-sm text-muted-foreground">{recipients.length} destinatário{recipients.length === 1 ? '' : 's'} no público selecionado</p>
            </>
          )}
          <p className="text-xs text-muted-foreground">Comunicados restritos só entram no resumo quando o público escolhido faz parte deles.</p>
        </section>
      </div>

      <div className="min-w-0 space-y-3">
        <Tabs value={channel} onValueChange={(v) => setChannel(v as ShareChannel)}>
          <TabsList>
            <TabsTrigger value="whatsapp"><MessageCircle className="mr-1.5 h-4 w-4" />WhatsApp</TabsTrigger>
            <TabsTrigger value="email"><Mail className="mr-1.5 h-4 w-4" />E-mail</TabsTrigger>
          </TabsList>
        </Tabs>
        {channel === 'email' && (
          <div className="space-y-1">
            <Label htmlFor="share-subject">Assunto</Label>
            <Input id="share-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
        )}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="share-text">Mensagem ({items.length} {items.length === 1 ? 'comunicado' : 'comunicados'})</Label>
            {edited[channel] !== undefined && (
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEdited((e) => ({ ...e, [channel]: undefined }))}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />Restaurar texto automático
              </Button>
            )}
          </div>
          <Textarea
            id="share-text"
            value={text}
            onChange={(e) => setEdited((x) => ({ ...x, [channel]: e.target.value }))}
            placeholder="Nenhum comunicado vigente para esta seleção."
            className="min-h-[22rem] font-sans text-sm leading-relaxed"
          />
          {edited[channel] !== undefined && <p className="text-xs text-muted-foreground">Mensagem editada por você: mudanças na seleção só valem depois de restaurar o texto automático.</p>}
        </div>
        {channel === 'email' && (
          <p className="rounded-md border bg-muted p-3 text-sm text-muted-foreground">
            O envio por e-mail está desativado até a configuração do e-mail ser concluída. Você já pode revisar e copiar a mensagem.
            {isAdmin && <> O envio semanal é configurado em <Link to="/admin/notificacoes" className="font-medium text-primary underline">Notificações</Link>.</>}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={() => void copy()} disabled={!ready}><Copy className="mr-2 h-4 w-4" />Copiar mensagem</Button>
          {channel === 'whatsapp' ? (
            <Button asChild={ready} disabled={!ready}>
              {ready ? <a href={whatsAppUrl(text)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" />Compartilhar no WhatsApp</a>
                : <span><MessageCircle className="mr-2 h-4 w-4" />Compartilhar no WhatsApp</span>}
            </Button>
          ) : (
            <Button disabled title="Aguardando a configuração do e-mail"><Mail className="mr-2 h-4 w-4" />Enviar por e-mail</Button>
          )}
        </div>
      </div>
    </div>
  );
};

/** "Compartilhar resumo" do mural: todos os vigentes em uma mensagem por categoria, com link para o GVPS. */
export const AnnouncementsShareDialog: React.FC<Props & { disabled?: boolean }> = ({ disabled, ...props }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} disabled={disabled}>
        <Share2 className="mr-1.5 h-4 w-4" /> Compartilhar resumo
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[94vh] w-[calc(100vw-1rem)] max-w-5xl overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle>Compartilhar resumo</DialogTitle>
            <DialogDescription>Escolha o que entra no resumo, confira e edite a mensagem antes de compartilhar.</DialogDescription>
          </DialogHeader>
          {open && <ShareContent {...props} />}
        </DialogContent>
      </Dialog>
    </>
  );
};

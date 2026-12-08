import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { SELLER_FUNCTION_LABELS, SELLER_FUNCTION_ORDER } from '@/lib/crmSellerFunction';
import {
  downloadTrainingImportTemplate,
  readTrainingImportFile,
  type TrainingImportIssue,
  type TrainingImportPayloadRow,
} from '@/lib/trainingImport';
import {
  useImportTrainingBase,
  useSaveTrainingAssignment,
  useSaveTrainingCycle,
  type TrainingCycle,
} from '@/hooks/useTrainingStructure';

interface Directory {
  filiais: { id: string; nome: string }[];
  employees: { user_id: string; name: string }[];
}

export const TrainingImportDialog: React.FC<{
  open: boolean; onOpenChange: (open: boolean) => void; cycle: TrainingCycle | null; directory: Directory;
}> = ({ open, onOpenChange, cycle, directory }) => {
  const [file, setFile] = React.useState<File | null>(null);
  const [rows, setRows] = React.useState<TrainingImportPayloadRow[]>([]);
  const [issues, setIssues] = React.useState<TrainingImportIssue[]>([]);
  const [reading, setReading] = React.useState(false);
  const mutation = useImportTrainingBase();
  React.useEffect(() => { if (open) { setFile(null); setRows([]); setIssues([]); } }, [open]);

  const parse = async (next: File | null) => {
    setFile(next); setRows([]); setIssues([]);
    if (!next) return;
    setReading(true);
    try {
      const result = await readTrainingImportFile(next, directory);
      setRows(result.rows); setIssues(result.issues);
    } catch { setIssues([{ row: 1, message: 'Não foi possível ler o arquivo. Use o modelo Excel.' }]); }
    finally { setReading(false); }
  };
  const submit = async () => {
    if (!cycle || !file || !rows.length || issues.length) return;
    try {
      const result = await mutation.mutateAsync({ cycleId: cycle.id, fileName: file.name, rows });
      toast.success(`${result.imported_rows} linha(s) importada(s), com ${result.assignments} atribuição(ões).`);
      onOpenChange(false);
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Não foi possível importar a base.'); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Importar nova base de treinamentos</DialogTitle><DialogDescription>Ciclo: {cycle?.name ?? 'Nenhum ciclo ativo'}. Nada é gravado durante a prévia.</DialogDescription></DialogHeader>
      <Button variant="outline" onClick={() => void downloadTrainingImportTemplate()}><Download className="mr-2 h-4 w-4" /> Baixar modelo Excel</Button>
      <div className="space-y-2"><Label htmlFor="training-import-file">Arquivo Excel</Label><Input id="training-import-file" type="file" accept=".xlsx,.xls" disabled={!cycle || reading || mutation.isPending} onChange={(event) => void parse(event.target.files?.[0] ?? null)} /></div>
      {!cycle && <Alert variant="destructive"><AlertDescription>Configure e ative um ciclo antes de importar.</AlertDescription></Alert>}
      {(reading || mutation.isPending) && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {mutation.isPending ? 'Importando...' : 'Validando planilha...'}</p>}
      {file && !reading && <div className="flex flex-wrap gap-2"><Badge variant="secondary">{rows.length} atribuição(ões) válidas</Badge><Badge variant={issues.length ? 'destructive' : 'secondary'}>{issues.length} pendência(s) de validação</Badge></div>}
      {issues.length > 0 && <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-3">{issues.slice(0, 50).map((issue, index) => <p key={`${issue.row}-${index}`} className="text-xs text-destructive">Linha {issue.row}: {issue.message}</p>)}{issues.length > 50 && <p className="text-xs text-muted-foreground">Exibindo as primeiras 50 pendências.</p>}</div>}
      {rows.length > 0 && issues.length === 0 && <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-3">{rows.slice(0, 30).map((row, index) => <p key={`${row.name}-${index}`} className="text-xs"><span className="font-medium">{row.name}</span> · {row.hours} h · {row.operational_function ? 'Função' : row.filial_id ? 'Filial' : 'Colaborador'}</p>)}{rows.length > 30 && <p className="text-xs text-muted-foreground">Exibindo as primeiras 30 linhas válidas.</p>}</div>}
      <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button onClick={() => void submit()} disabled={!cycle || !rows.length || !!issues.length || reading || mutation.isPending}><Upload className="mr-2 h-4 w-4" /> Importar base</Button></DialogFooter>
    </DialogContent></Dialog>
  );
};

export const TrainingAssignmentDialog: React.FC<{
  open: boolean; onOpenChange: (open: boolean) => void; cycle: TrainingCycle | null; directory: Directory;
}> = ({ open, onOpenChange, cycle, directory }) => {
  const mutation = useSaveTrainingAssignment();
  const [name, setName] = React.useState('');
  const [hours, setHours] = React.useState('');
  const [mandatory, setMandatory] = React.useState(true);
  const [counts, setCounts] = React.useState(true);
  const [type, setType] = React.useState<'funcao' | 'filial' | 'colaborador'>('funcao');
  const [target, setTarget] = React.useState('');
  React.useEffect(() => { if (open) { setName(''); setHours(''); setMandatory(true); setCounts(true); setType('funcao'); setTarget(''); } }, [open]);
  const targets = type === 'funcao' ? SELLER_FUNCTION_ORDER.map((fn) => ({ id: fn, name: SELLER_FUNCTION_LABELS[fn] })) : type === 'filial' ? directory.filiais.map((f) => ({ id: f.id, name: f.nome })) : directory.employees;
  const submit = async () => {
    const parsedHours = Number(hours.replace(',', '.'));
    if (!cycle || !name.trim() || !target || !Number.isFinite(parsedHours) || parsedHours <= 0) return toast.error('Preencha treinamento, horas e atribuição.');
    try {
      await mutation.mutateAsync({ cycleId: cycle.id, row: { name: name.trim(), hours: parsedHours, mandatory, counts_for_goal: counts, operational_function: type === 'funcao' ? target : null, filial_id: type === 'filial' ? target : null, user_id: type === 'colaborador' ? target : null } });
      toast.success('Treinamento e atribuição salvos.'); onOpenChange(false);
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.'); }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Novo treinamento e atribuição</DialogTitle><DialogDescription>A meta considera apenas itens obrigatórios que contam para a meta.</DialogDescription></DialogHeader><div className="space-y-3">
    <div className="space-y-1"><Label>Nome do treinamento</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
    <div className="space-y-1"><Label>Carga horária</Label><Input type="number" min="0.5" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} /></div>
    <div className="flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm"><Checkbox checked={mandatory} onCheckedChange={(value) => setMandatory(value === true)} /> Obrigatório</label><label className="flex items-center gap-2 text-sm"><Checkbox checked={counts} onCheckedChange={(value) => setCounts(value === true)} /> Conta para a meta</label></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label>Atribuir por</Label><Select value={type} onValueChange={(value) => { setType(value as typeof type); setTarget(''); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="funcao">Função</SelectItem><SelectItem value="filial">Filial</SelectItem><SelectItem value="colaborador">Colaborador</SelectItem></SelectContent></Select></div><div className="space-y-1"><Label>Atribuição</Label><Select value={target} onValueChange={setTarget}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{targets.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div></div>
  </div><DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button onClick={() => void submit()} disabled={!cycle || mutation.isPending}>{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar</Button></DialogFooter></DialogContent></Dialog>;
};

export const TrainingCycleDialog: React.FC<{ open: boolean; onOpenChange: (open: boolean) => void; cycles: TrainingCycle[] }> = ({ open, onOpenChange, cycles }) => {
  const mutation = useSaveTrainingCycle();
  const [selected, setSelected] = React.useState('new');
  const [name, setName] = React.useState('');
  const [start, setStart] = React.useState('');
  const [end, setEnd] = React.useState('');
  const [active, setActive] = React.useState(false);
  const load = (id: string) => {
    setSelected(id); const cycle = cycles.find((item) => item.id === id);
    setName(cycle?.name ?? ''); setStart(cycle?.start_date ?? ''); setEnd(cycle?.end_date ?? ''); setActive(cycle?.active ?? false);
  };
  React.useEffect(() => { if (open) load(cycles.find((cycle) => cycle.active)?.id ?? 'new'); }, [open, cycles]);
  const submit = async () => {
    if (!name.trim() || !start || !end || end < start) return toast.error('Informe nome e um período válido.');
    try { await mutation.mutateAsync({ id: selected === 'new' ? null : selected, name: name.trim(), start_date: start, end_date: end, active }); toast.success('Ciclo salvo.'); onOpenChange(false); }
    catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o ciclo.'); }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Ciclos de treinamento</DialogTitle><DialogDescription>Configure o início e o encerramento de cada ano fiscal.</DialogDescription></DialogHeader><div className="space-y-3">
    <div className="space-y-1"><Label>Ciclo</Label><Select value={selected} onValueChange={load}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="new">Novo ciclo</SelectItem>{cycles.map((cycle) => <SelectItem key={cycle.id} value={cycle.id}>{cycle.name}</SelectItem>)}</SelectContent></Select></div>
    <div className="space-y-1"><Label>Nome</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ano fiscal 2027/2028" /></div>
    <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>Início</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div><div className="space-y-1"><Label>Encerramento</Label><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div></div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={active} onCheckedChange={(value) => setActive(value === true)} /> Ciclo ativo</label>
  </div><DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button onClick={() => void submit()} disabled={mutation.isPending}><FileSpreadsheet className="mr-2 h-4 w-4" /> Salvar ciclo</Button></DialogFooter></DialogContent></Dialog>;
};

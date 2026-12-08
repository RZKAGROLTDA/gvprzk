import React from 'react';
import { Copy, FileDown, MessageCircle, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { CommercialReportView } from '@/components/myday/CommercialReportView';
import { reportToWhatsApp, whatsAppUrl, type CommercialReport } from '@/lib/commercialReport';

const APP_URL = 'https://gvprzk.lovable.app';

/** "Compartilhar resumo": pré-visualização, WhatsApp manual, copiar e PDF. */
export function ShareSummaryDialog({ report, resultsLoading, disabled, onPreviewChange, resultsError }: { report: CommercialReport | null; resultsLoading?: boolean; disabled?: boolean; resultsError?: boolean; onPreviewChange?: (open: boolean) => void }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const text = React.useMemo(() => (report ? reportToWhatsApp(report, APP_URL) : ''), [report]);
  const ready = !!report && !resultsLoading && !resultsError && !!report.results;

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast({ title: 'Resumo copiado' }); }
    catch { toast({ title: 'Não foi possível copiar', variant: 'destructive' }); }
  };
  const pdf = async () => {
    if (!report) return;
    setBusy(true);
    try {
      const { commercialReportPdf } = await import('@/lib/commercialReportPdf');
      const blob = await commercialReportPdf(report);
      const name = `Resumo_${report.title.replace(/[^\p{L}\p{N}]+/gu, '_')}_${report.period.replace(/\D+/g, '-')}.pdf`;
      const file = new File([blob], name, { type: 'application/pdf' });
      const url = URL.createObjectURL(file);
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { toast({ title: 'Não foi possível gerar o PDF', variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  return <>
    <Button variant="outline" size="sm" onClick={() => { setOpen(true); onPreviewChange?.(true); }} disabled={disabled || !report}><Share2 className="mr-2 h-4 w-4" />Compartilhar resumo</Button>
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); onPreviewChange?.(o); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Compartilhar resumo</DialogTitle>
          <DialogDescription>Confira o conteúdo antes de compartilhar. Ele segue os filtros e o período selecionados.</DialogDescription>
        </DialogHeader>
        {resultsError && <p className="text-sm text-destructive">Não foi possível carregar todos os indicadores. Feche e abra novamente para tentar.</p>}
        {report && <Tabs defaultValue="visual">
          <TabsList><TabsTrigger value="visual">Pré-visualização</TabsTrigger><TabsTrigger value="texto">Texto do WhatsApp</TabsTrigger></TabsList>
          <TabsContent value="visual"><CommercialReportView report={report} resultsLoading={resultsLoading} /></TabsContent>
          <TabsContent value="texto"><pre className="whitespace-pre-wrap rounded-md border bg-muted p-3 font-sans text-sm">{text}</pre></TabsContent>
        </Tabs>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background pt-3">
          <Button variant="outline" onClick={() => void copy()} disabled={!ready}><Copy className="mr-2 h-4 w-4" />Copiar resumo</Button>
          <Button variant="outline" onClick={() => void pdf()} disabled={!ready || busy}><FileDown className="mr-2 h-4 w-4" />{busy ? 'Gerando…' : 'Gerar PDF'}</Button>
          <Button asChild={ready} disabled={!ready}>
            {ready ? <a href={whatsAppUrl(text)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" />Compartilhar no WhatsApp</a>
              : <span><MessageCircle className="mr-2 h-4 w-4" />Compartilhar no WhatsApp</span>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

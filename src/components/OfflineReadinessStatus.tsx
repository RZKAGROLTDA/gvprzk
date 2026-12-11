import React from 'react';
import { CheckCircle2, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOfflineReadiness } from '@/hooks/useOfflineReadiness';

/** Situação da preparação offline deste aparelho (só aparece onde há Service Worker). */
export const OfflineReadinessStatus: React.FC = () => {
  const { readiness, retry, retrying } = useOfflineReadiness();
  if (readiness.state === 'unsupported') return null;

  if (readiness.state === 'ready') {
    return (
      <div role="status" className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-2 text-xs">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span>Pronto para uso offline</span>
      </div>
    );
  }

  if (readiness.state === 'failed') {
    return (
      <div role="status" className="flex items-center justify-between gap-2 rounded-md border border-destructive/20 bg-destructive/10 p-2 text-xs text-destructive">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Falha na preparação do uso offline{readiness.total > 0 ? ` (${readiness.done} de ${readiness.total})` : ''}
        </span>
        <Button onClick={() => void retry()} disabled={retrying || !navigator.onLine} size="sm" variant="outline" className="h-7 shrink-0 text-xs">
          <RefreshCw className={`mr-1 h-3 w-3 ${retrying ? 'animate-spin' : ''}`} /> Tentar novamente
        </Button>
      </div>
    );
  }

  const text =
    readiness.state === 'update-pending'
      ? 'Nova versão pronta para uso offline; o app será atualizado'
      : readiness.state === 'preparing' && readiness.total > 0
        ? `Preparando uso offline (${readiness.done} de ${readiness.total})`
        : 'Preparando uso offline…';

  return (
    <div role="status" className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      <span>{text}</span>
    </div>
  );
};

export default OfflineReadinessStatus;

import React from 'react';
import { History } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

/** Identificação visual única de registros vindos de outro vendedor. */
export const ReceivedHistoryBadge: React.FC<{ author?: string | null; className?: string }> = ({ author, className }) => (
  <Badge variant="outline" className={`gap-1 border-primary/40 font-normal ${className ?? ''}`}>
    <History className="h-3 w-3" />
    Histórico recebido{author ? ` · ${author}` : ''}
  </Badge>
);

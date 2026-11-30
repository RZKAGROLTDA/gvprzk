import React, { useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

/** Seleção múltipla com pesquisa, Selecionar todas e Limpar seleção. */
export const MultiCheckFilter: React.FC<{
  label: string;
  allLabel: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchable?: boolean;
  disabled?: boolean;
}> = ({ label, allLabel, options, selected, onChange, searchable, disabled }) => {
  const [q, setQ] = useState('');
  const sel = new Set(selected);
  const count = options.filter((o) => sel.has(o.value)).length;
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const summary = options.length > 0 && count === options.length ? allLabel
    : count === 0 ? `Nenhuma ${label.toLowerCase()} selecionada`
    : count === 1 ? options.find((o) => sel.has(o.value))!.label
    : `${count} de ${options.length} ${label.toLowerCase()}`;
  const toggle = (v: string) => onChange(sel.has(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" disabled={disabled} aria-label={label} className="h-10 w-full justify-between px-3 font-normal">
          <span className="truncate">{summary}</span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        {searchable && (
          <div className="relative mb-2">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar..." className="h-9 pl-8" />
          </div>
        )}
        <div className="mb-1 flex items-center justify-between gap-1 text-xs">
          <span className="text-muted-foreground">{count} selecionada{count === 1 ? '' : 's'}</span>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onChange(options.map((o) => o.value))}>Selecionar todas</Button>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onChange([])}>Limpar seleção</Button>
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto">
          {shown.length === 0 ? <p className="p-2 text-sm text-muted-foreground">Nada encontrado.</p> : shown.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <Checkbox checked={sel.has(o.value)} onCheckedChange={() => toggle(o.value)} />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

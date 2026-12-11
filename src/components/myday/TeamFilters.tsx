import React from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { CRM_DIVISIONAIS, divisionalOfFilial } from '@/lib/crmDivisional';
import { SELLER_FUNCTION_LABELS, SELLER_FUNCTION_ORDER, sellerFunctionOf } from '@/lib/crmSellerFunction';
import { filterScopedMyDayTeamRows, type MyDayTeamViewFilters } from '@/lib/myDayTraining';
import type { MyDayTeamRow } from '@/lib/myDay';

interface TeamFiltersProps {
  filiais: { id: string; nome: string }[];
  rows: MyDayTeamRow[];
  filters: MyDayTeamViewFilters;
  onChange: (next: MyDayTeamViewFilters) => void;
}

const ALL = 'all';
const multi = <T extends string>(value: T[] | null, all: T[], next: T[]): T[] | null =>
  next.length === all.length ? null : next;

export const TeamFilters: React.FC<TeamFiltersProps> = ({ filiais, rows, filters, onChange }) => {
  const divisionalOptions = CRM_DIVISIONAIS
    .filter((divisional) => filiais.some((filial) => divisionalOfFilial(filial.nome) === divisional))
    .map((value) => ({ value, label: value }));
  const availableFiliais = filiais.filter((filial) =>
    filters.divisionals === null || filters.divisionals.includes(divisionalOfFilial(filial.nome) as never));
  // Enquanto a equipe carrega (ou se vier vazia), oferece todas as funções em vez de uma lista vazia.
  const presentFunctions = SELLER_FUNCTION_ORDER
    .filter((fn) => rows.some((row) => sellerFunctionOf(row.operational_role ?? row.role, row.filial_nome) === fn));
  const functionOptions = (presentFunctions.length > 0 ? presentFunctions : SELLER_FUNCTION_ORDER)
    .map((value) => ({ value, label: SELLER_FUNCTION_LABELS[value] }));
  const collaboratorRows = filterScopedMyDayTeamRows(rows, { ...filters, userId: null, search: '' });
  const collaborators = [...collaboratorRows].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const hasFilters = filters.divisionals !== null || filters.filialIds !== null || filters.functions !== null || !!filters.userId || !!filters.search;

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Divisional</Label>
          <MultiCheckFilter
            label="Divisional" allLabel="Todas as divisionais" options={divisionalOptions}
            selected={filters.divisionals ?? divisionalOptions.map((option) => option.value)}
            onChange={(next) => onChange({ ...filters, divisionals: multi(filters.divisionals, divisionalOptions.map((o) => o.value), next as typeof divisionalOptions[number]['value'][]), filialIds: null, userId: null })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Filiais</Label>
          <MultiCheckFilter
            label="Filiais" allLabel="Todas as filiais" searchable
            options={availableFiliais.map((filial) => ({ value: filial.id, label: filial.nome }))}
            selected={filters.filialIds ?? availableFiliais.map((filial) => filial.id)}
            onChange={(next) => onChange({ ...filters, filialIds: multi(filters.filialIds, availableFiliais.map((f) => f.id), next), userId: null })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Funções comerciais</Label>
          <MultiCheckFilter
            label="Funções" allLabel="Todas as funções" options={functionOptions}
            selected={filters.functions ?? functionOptions.map((option) => option.value)}
            onChange={(next) => onChange({ ...filters, functions: multi(filters.functions, functionOptions.map((o) => o.value), next as typeof functionOptions[number]['value'][]), userId: null })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Colaborador</Label>
          <Select value={filters.userId ?? ALL} onValueChange={(value) => onChange({ ...filters, userId: value === ALL ? null : value })}>
            <SelectTrigger><SelectValue placeholder="Todos os colaboradores" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos os colaboradores</SelectItem>
              {collaborators.map((row) => <SelectItem key={row.user_id} value={row.user_id}>{row.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="my-day-team-search" className="text-xs text-muted-foreground">Pesquisa por nome</Label>
          <Input id="my-day-team-search" value={filters.search} onChange={(event) => onChange({ ...filters, search: event.target.value })} placeholder="Digite o nome" />
        </div>
      </div>
      {hasFilters && (
        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => onChange({ divisionals: null, filialIds: null, functions: null, userId: null, search: '' })}>
          Limpar filtros
        </Button>
      )}
    </div>
  );
};

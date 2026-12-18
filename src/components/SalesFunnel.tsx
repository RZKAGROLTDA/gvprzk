import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Eye, RefreshCw, ChevronDown, ChevronUp, Edit, BarChart3, Users, TrendingUp, MapPin, Database, Trash2, Loader2 } from 'lucide-react';
import { useUserRole } from '@/hooks/useUserRole';
import { useFilteredConsultants } from '@/hooks/useFilteredConsultants';
import { toast } from 'sonner';
import { Task } from '@/types/task';

import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { OpportunityDetailsModal } from '@/components/OpportunityDetailsModal';
import { TaskFormVisualization } from '@/components/TaskFormVisualization';
import { OpportunityReport } from '@/components/OpportunityReport';
import { TaskEditModal } from '@/components/TaskEditModal';
import { calculateTaskSalesValue } from '@/lib/salesValueCalculator';
import { formatSalesValue, getSalesValueAsNumber } from '@/lib/securityUtils';
import { getFilialNameRobust, loadFiliaisCache } from '@/lib/taskStandardization';
import { useInfiniteSalesData } from '@/hooks/useInfiniteSalesData';
import { ClientFilter, matchesClient, type SelectedClient } from '@/components/ClientFilter';
import { CRM_DIVISIONAIS, divisionalOfFilial, type CrmDivisional } from '@/lib/crmDivisional';
import { metricsFromTasks, recordsForStage, type ActivityKind, type FunnelStage } from '@/lib/salesFunnelView';
import { transferTypeLabel } from '@/lib/commercialTransferView';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { SELLER_FUNCTION_LABELS, SELLER_FUNCTION_ORDER, sellerFunctionOf, type SellerFunction } from '@/lib/crmSellerFunction';
import { useActiveFilialFilter } from '@/hooks/useActiveFilialFilter';
import { SalesFunnelChart, ActivityBreakdown, FunnelRecords, STAGE_LABEL, type FunnelRow } from '@/components/funnel/SalesFunnelChart';
import { DataMigrationPanel } from '@/components/DataMigrationPanel';
import { parseLocalDate, formatDateDisplay } from '@/lib/utils';
import { classifyChecklistTasks, jdLabel, jdVariant } from '@/lib/jdChassis';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface SalesFunnelData {
  contacts: {
    count: number;
    value: number;
  };
  prospects: {
    count: number;
    value: number;
  };
  sales: {
    count: number;
    value: number;
  };
  partialSales: {
    count: number;
    value: number;
  };
  lostSales: {
    count: number;
    value: number;
  };
}
interface CoverageData {
  consultant: string;
  filial: string;
  totalClients: number;
  visitedClients: number;
  coverage: number;
}
interface ClientDetails {
  client: string;
  filial: string;
  consultant: string;
  totalActivities: number;
  lastActivity: Date;
  salesValue: number;
  status: string;
}

type SortState = { key: string; dir: 'asc' | 'desc' } | null;

function sortRows<T>(rows: T[], get: (r: T) => string | number, dir: 'asc' | 'desc'): T[] {
  const m = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * m;
    return String(x).localeCompare(String(y), 'pt-BR', { sensitivity: 'base' }) * m;
  });
}

const SortHead: React.FC<{ label: string; k: string; sort: SortState; onSort: (s: SortState) => void; align?: 'right' }> = ({ label, k, sort, onSort, align }) => {
  const active = sort?.key === k;
  const Icon = !active ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TableHead className={`whitespace-nowrap ${align === 'right' ? 'text-right' : ''}`} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`inline-flex items-center gap-1 hover:text-foreground ${active ? 'text-foreground' : ''}`}
        onClick={() => onSort(!active ? { key: k, dir: 'desc' } : sort!.dir === 'desc' ? { key: k, dir: 'asc' } : null)}>
        {label}<Icon className="h-3.5 w-3.5 opacity-70" />
      </button>
    </TableHead>
  );
};

const STATUS_TONE: Record<string, string> = {
  'Venda Total': 'bg-metric-visits-soft text-metric-visits',
  'Venda Parcial': 'bg-metric-calls-soft text-metric-calls',
  'Venda Perdida': 'bg-metric-lost-soft text-metric-lost',
  'Prospect': 'bg-metric-clients-soft text-metric-clients',
};

export const SalesFunnel: React.FC = () => {
  const navigate = useNavigate();
  const [selectedPeriod, setSelectedPeriod] = useState<string>('7');
  const [selectedConsultant, setSelectedConsultant] = useState<string>('all');
  // null = todas as opções compatíveis; arrays vazios = nenhum registro.
  const [selectedFiliais, setSelectedFiliais] = useState<string[] | null>(null);
  const [selectedFiliaisAtendidas, setSelectedFiliaisAtendidas] = useState<string[] | null>(null);
  const [selectedFunctions, setSelectedFunctions] = useState<SellerFunction[] | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<string>('all');
  const [selectedDivisional, setSelectedDivisional] = useState<'all' | CrmDivisional>('all');
  const [funnelStage, setFunnelStage] = useState<FunnelStage>('contacts');
  const [funnelActivity, setFunnelActivity] = useState<ActivityKind | null>(null);
  const [funnelLimit, setFunnelLimit] = useState(50);
  const [jdFilter, setJdFilter] = useState<string>('all');
  const [reportSort, setReportSort] = useState<SortState>(null);
  const [detailsSort, setDetailsSort] = useState<SortState>(null);
  const [itemsPerPage, setItemsPerPage] = useState<string>('50');
  const [displayPage, setDisplayPage] = useState<number>(1);
  // Deep-link opcional (?view=details) usado pelo Meu Dia — sem alterar o padrão atual.
  const initialView = ((): 'overview' | 'funnel' | 'coverage' | 'details' | 'migration' => {
    const requested = new URLSearchParams(window.location.search).get('view');
    return requested === 'funnel' || requested === 'coverage' || requested === 'details'
      ? requested
      : 'overview';
  })();
  const [activeView, setActiveView] = useState<'overview' | 'funnel' | 'coverage' | 'details' | 'migration'>(initialView);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isVisualizationModalOpen, setIsVisualizationModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isTaskVisualizationOpen, setIsTaskVisualizationOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [taskToDelete, setTaskToDelete] = useState<{ id: string; name: string } | null>(null);
  const [selectedClient, setSelectedClient] = useState<SelectedClient | null>(null);
  const queryClient = useQueryClient();
  const { isAdmin, isSupervisor, isLoading: isLoadingRole } = useUserRole();
  const { filialId: scopedFilialId, allowedFiliais, isGlobal, isScopeReady } = useActiveFilialFilter();

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log('🔧 SalesFunnel: Estado do admin:', { isAdmin, isSupervisor, isLoadingRole });
  }

  // Track whether the consultant filter was explicitly chosen in THIS session.
  // For supervisors, we never want a stale/persisted consultant id to silently
  // scope the dashboard to an empty subset.
  const consultantExplicitRef = useRef(false);

  const handleConsultantChange = useCallback((value: string) => {
    consultantExplicitRef.current = value !== 'all';
    setSelectedConsultant(value);
  }, []);

  // Defensive sweep: when the user is a supervisor, clear any persisted
  // consultant filter that could be cached from a previous session/profile.
  useEffect(() => {
    if (!isSupervisor) return;
    try {
      Object.keys(localStorage).forEach((k) => {
        if (/consultant|selectedConsultant|analise.?gerencial|sales.?funnel/i.test(k)) {
          localStorage.removeItem(k);
        }
      });
    } catch {}
    if (!consultantExplicitRef.current && selectedConsultant !== 'all') {
      setSelectedConsultant('all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSupervisor]);

  const handleClearFilters = useCallback(() => {
    consultantExplicitRef.current = false;
    setSelectedPeriod('7');
    setSelectedConsultant('all');
    setSelectedFiliais(null);
    setSelectedFiliaisAtendidas(null);
    setSelectedFunctions(null);
    setSelectedDivisional('all');
    setSelectedActivity('all');
    setSelectedClient(null);
    setJdFilter('all');
    queryClient.invalidateQueries({ queryKey: ['consolidated-sales-metrics-v2'] });
    queryClient.invalidateQueries({ queryKey: ['client-details'] });
    queryClient.invalidateQueries({ queryKey: ['infinite-sales-data'] });
    toast.success('Filtros limpos');
  }, [queryClient]);

  // Usuários apenas do escopo já autorizado; a função comercial não é role de acesso.
  const { consultants } = useFilteredConsultants(isGlobal ? null : scopedFilialId);

  // Fetch filiais
  const {
    data: filiais = []
  } = useQuery({
    queryKey: ['filiais'],
    enabled: isGlobal,
    queryFn: async () => {
      const {
        data,
        error
      } = await supabase.from('filiais').select('id, nome');
      if (error) throw error;
      return data || [];
    },
    staleTime: 15 * 60 * 1000, // 15 min - dados estáticos
    gcTime: 60 * 60 * 1000, // 1 hora
  });
  

  // Initialize filial cache on component mount
  useEffect(() => {
    loadFiliaisCache().catch(() => {});
  }, []);

  // Escopo e opções encadeadas. Não-global permanece na Filial Ativa; global
  // pode combinar filiais, sempre dentro da lista autorizada pelo servidor.
  const visibleFiliais = useMemo(
    () => (isGlobal ? filiais : allowedFiliais).map(f => ({ id: f.id, nome: f.nome })),
    [isGlobal, filiais, allowedFiliais],
  );
  const scopedFiliais = useMemo(
    () => !isGlobal && scopedFilialId ? visibleFiliais.filter(f => f.id === scopedFilialId) : visibleFiliais,
    [isGlobal, scopedFilialId, visibleFiliais],
  );
  const divisionalFiliais = useMemo(
    () => selectedDivisional === 'all' ? scopedFiliais : scopedFiliais.filter(f => divisionalOfFilial(f.nome) === selectedDivisional),
    [scopedFiliais, selectedDivisional],
  );
  const effectiveFilialIds = useMemo(
    () => selectedFiliais === null ? divisionalFiliais.map(f => f.id) : divisionalFiliais.filter(f => selectedFiliais.includes(f.id)).map(f => f.id),
    [selectedFiliais, divisionalFiliais],
  );
  const selectedFilialNames = useMemo(
    () => divisionalFiliais.filter(f => effectiveFilialIds.includes(f.id)).map(f => f.nome),
    [divisionalFiliais, effectiveFilialIds],
  );
  const filialFilter: string | string[] = isGlobal && selectedDivisional === 'all' && selectedFiliais === null ? 'all' : selectedFilialNames;
  const attendedNames = useMemo(
    () => selectedFiliaisAtendidas === null ? 'all' : visibleFiliais.filter(f => selectedFiliaisAtendidas.includes(f.id)).map(f => f.nome),
    [selectedFiliaisAtendidas, visibleFiliais],
  );

  const filialNameById = useMemo(() => new Map(visibleFiliais.map(f => [f.id, f.nome])), [visibleFiliais]);
  const consultantsInFiliais = useMemo(
    () => consultants.filter(c => !c.filial_id || effectiveFilialIds.includes(c.filial_id)),
    [consultants, effectiveFilialIds],
  );
  const consultantsWithFunction = useMemo(
    () => consultantsInFiliais.map(c => ({ ...c, commercialFunction: sellerFunctionOf(c.role, c.filial_id ? filialNameById.get(c.filial_id) : null) })),
    [consultantsInFiliais, filialNameById],
  );
  const functionOptions = useMemo(
    () => SELLER_FUNCTION_ORDER.filter(fn => consultantsWithFunction.some(c => c.commercialFunction === fn)),
    [consultantsWithFunction],
  );
  const effectiveFunctions = selectedFunctions === null ? functionOptions : functionOptions.filter(fn => selectedFunctions.includes(fn));
  const allFunctionsSelected = selectedFunctions === null || effectiveFunctions.length === functionOptions.length;
  const sellerOptions = useMemo(
    () => allFunctionsSelected ? consultantsWithFunction : consultantsWithFunction.filter(c => effectiveFunctions.includes(c.commercialFunction)),
    [allFunctionsSelected, consultantsWithFunction, effectiveFunctions],
  );
  const effectiveConsultant = isSupervisor && !consultantExplicitRef.current ? 'all' : selectedConsultant;
  const responsibleIds = effectiveConsultant !== 'all' || allFunctionsSelected ? null : sellerOptions.map(c => c.id);

  useEffect(() => {
    if (selectedConsultant !== 'all' && consultants.length > 0 && !sellerOptions.some(c => c.id === selectedConsultant)) {
      consultantExplicitRef.current = false;
      setSelectedConsultant('all');
    }
  }, [selectedConsultant, consultants.length, sellerOptions]);

  const filters = useMemo(() => ({
    period: selectedPeriod,
    consultantId: effectiveConsultant,
    filial: filialFilter,
    filialAtendida: attendedNames,
    responsibleIds,
    activity: selectedActivity,
    client: selectedClient,
    enabled: isScopeReady,
  }), [selectedPeriod, effectiveConsultant, filialFilter, attendedNames, responsibleIds, selectedActivity, selectedClient, isScopeReady]);

  // Uma única fonte alimenta as quatro visões. Todas as páginas são carregadas
  // antes dos cálculos; "Exibir" só limita as linhas renderizadas.
  const {
    data: infiniteSalesData,
    isLoading: isLoadingInfiniteData,
    error: salesError,
    refetch: refetchSales,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteSalesData(filters);

  const currentDataSource = useMemo(() => {
    const rows = infiniteSalesData || [];
    return selectedClient ? rows.filter((sale: any) => matchesClient(selectedClient, sale.clientCode ?? sale.clientcode ?? null, sale.clientName ?? sale.client)) : rows;
  }, [infiniteSalesData, selectedClient]);
  const filteredSalesData = currentDataSource;
  const consolidatedMetrics = useMemo(() => metricsFromTasks(filteredSalesData.map(sale => ({
    taskType: sale.taskType,
    isProspect: sale.isProspect,
    salesConfirmed: sale.salesConfirmed,
    salesType: sale.salesType,
    salesValue: sale.taskSalesValue,
    partialSalesValue: sale.taskPartialSalesValue,
  }))), [filteredSalesData]);
  const overviewMetrics = consolidatedMetrics.overview;
  const funnelMetrics = consolidatedMetrics.funnel;
  const isLoadingMetrics = isLoadingInfiniteData || !!hasNextPage;
  const isLoadingOverview = isLoadingMetrics;
  const isLoadingFunnel = isLoadingMetrics;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Detalhes usa exatamente os mesmos registros filtrados das demais visões.
  const clientDetailsData = useMemo(() => filteredSalesData.map(sale => ({
    id: sale.taskId,
    client: sale.clientName,
    responsible: sale.responsible,
    filial: sale.filial || 'Sem Filial',
    taskType: sale.taskType,
    isProspect: sale.isProspect,
    salesConfirmed: sale.salesConfirmed,
    salesType: sale.salesStatus,
    salesValue: sale.taskSalesValue,
    partialSalesValue: sale.taskPartialSalesValue,
    createdAt: sale.createdAt,
    created_by: sale.createdBy,
  })), [filteredSalesData]);
  const clientDetailsTotalCount = clientDetailsData.length;
  const isLoadingData = isLoadingInfiniteData || !!hasNextPage;

  // Resetar página de display quando filtros ou itemsPerPage mudam
  React.useEffect(() => {
    setDisplayPage(1);
  }, [filters, itemsPerPage]);

  // Observer para scroll infinito - aba 'coverage' (Relatório)
  const observerTarget = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (activeView !== 'coverage') return;

    const observer = new IntersectionObserver(
      entries => {
        if (!entries[0].isIntersecting) return;
        const shownCount = itemsPerPage === 'all'
          ? Infinity
          : parseInt(itemsPerPage) * displayPage;
        const hasMoreLoaded = shownCount < filteredSalesData.length;
        if (hasMoreLoaded) {
          // Avança display sem nova query
          setDisplayPage(p => p + 1);
        } else if (hasNextPage && !isFetchingNextPage) {
          // Busca próxima página no backend e avança display
          fetchNextPage();
          setDisplayPage(p => p + 1);
        }
      },
      { threshold: 0.1 }
    );

    const currentTarget = observerTarget.current;
    if (currentTarget) observer.observe(currentTarget);
    return () => { if (currentTarget) observer.unobserve(currentTarget); };
  }, [activeView, hasNextPage, isFetchingNextPage, fetchNextPage, displayPage, itemsPerPage, filteredSalesData.length]);

  // Fetch opportunities data to get valor_total_oportunidade and valor_venda_fechada
  // OTIMIZAÇÃO Disk IO: só carregar na aba Relatório e sem COUNT exact
  const {
    data: opportunitiesQueryResult
  } = useQuery({
    queryKey: ['opportunities-data', filialFilter, attendedNames, selectedPeriod, effectiveConsultant, responsibleIds],
    queryFn: async () => {
      console.log('🔄 Carregando opportunities com filtros...');
      
      // OTIMIZAÇÃO Disk IO: Selecionar campos necessários + JOIN com task para pegar responsible + filial_atendida
      // !inner para permitir filtro no relacionamento
      let query = supabase
        .from('opportunities')
        .select('id, task_id, cliente_nome, filial, status, valor_total_oportunidade, valor_venda_fechada, data_criacao, created_at, updated_at, tasks!fk_opportunities_task!inner(responsible, task_type, filial_atendida, created_by, created_at)');

      if (Array.isArray(filialFilter)) query = query.in('filial', filialFilter);
      else if (filialFilter !== 'all') query = query.eq('filial', filialFilter);
      if (Array.isArray(attendedNames)) query = query.in('tasks.filial_atendida', attendedNames);
      else if (attendedNames !== 'all') query = query.eq('tasks.filial_atendida', attendedNames);
      if (effectiveConsultant !== 'all') query = query.eq('tasks.created_by', effectiveConsultant);
      else if (responsibleIds !== null) query = query.in('tasks.created_by', responsibleIds);

      // Aplicar filtro de período
      if (selectedPeriod !== 'all') {
        const daysAgo = parseInt(selectedPeriod);
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - daysAgo);
        query = query.gte('data_criacao', cutoffDate.toISOString());
      }

      const { data, error } = await query.order('data_criacao', { ascending: false }).limit(500);
      
      if (error) {
        console.error('❌ Erro ao carregar opportunities:', error);
        throw error;
      }
      console.log('✅ Opportunities carregadas:', {
        total: data?.length || 0,
        amostras: data?.slice(0, 3).map(o => ({
          cliente: o.cliente_nome,
          filial: o.filial,
          status: o.status
        }))
      });
      return { data: data || [] };
    },
    enabled: isScopeReady
      && !(Array.isArray(filialFilter) && filialFilter.length === 0)
      && !(Array.isArray(attendedNames) && attendedNames.length === 0)
      && responsibleIds?.length !== 0,
    staleTime: 10 * 60 * 1000, // 10 minutos - OTIMIZAÇÃO: slow queries
    gcTime: 30 * 60 * 1000, // 30 minutos no cache
    refetchOnMount: false, // OTIMIZAÇÃO: usar cache
    refetchOnWindowFocus: false, // OTIMIZAÇÃO: não recarregar ao focar janela
  });

  const opportunitiesData = opportunitiesQueryResult?.data || [];

  // Create a map for quick lookup of opportunity values
  const opportunityValues = useMemo(() => {
    const map = new Map();
    filteredSalesData.forEach(sale => {
      map.set(sale.taskId, {
        valor_total_oportunidade: sale.totalValue || 0,
        valor_venda_fechada: sale.closedValue || 0,
        status: sale.salesStatus === 'ganho' ? 'Venda Total' : sale.salesStatus === 'parcial' ? 'Venda Parcial' : sale.salesStatus === 'perdido' ? 'Venda Perdida' : 'Prospect',
      });
    });
    opportunitiesData.forEach(opp => {
      map.set(opp.task_id, {
        valor_total_oportunidade: opp.valor_total_oportunidade || 0,
        valor_venda_fechada: opp.valor_venda_fechada || 0,
        status: opp.status
      });
    });
    return map;
  }, [opportunitiesData, filteredSalesData]);
  const forceRefresh = useCallback(async () => {
    console.log('🔄 FUNNEL: Forçando atualização de dados...');

    // Invalidar todas as queries relacionadas
    const invalidateAll = async () => {
      await queryClient.invalidateQueries({
        queryKey: ['tasks-optimized']
      });
      await queryClient.invalidateQueries({
        queryKey: ['infinite-sales-data']
      });
      await queryClient.invalidateQueries({
        queryKey: ['consolidated-sales-metrics']
      });
      await queryClient.invalidateQueries({
        queryKey: ['client-details']
      });
      await queryClient.invalidateQueries({
        queryKey: ['consultants']
      });
      await queryClient.invalidateQueries({
        queryKey: ['filiais']
      });
      await queryClient.invalidateQueries({
        queryKey: ['opportunities-data']
      });
      console.log('♻️ FUNNEL: Todas as queries invalidadas');
    };
    await invalidateAll();
    await refetchSales();
  }, [queryClient, refetchSales]);

  // Utility functions for name matching
  const normalizeName = useCallback((name: string): string => {
    return name.toLowerCase().trim().replace(/\s+/g, ' ');
  }, []);
  const isNameMatch = useCallback((taskName: string, consultantName: string): boolean => {
    return normalizeName(taskName) === normalizeName(consultantName);
  }, [normalizeName]);

  // Converter salesData para formato de tasks para compatibilidade, incluindo opportunities standalone
  const filteredTasks = useMemo(() => {
    const tasksFromSales = filteredSalesData.map(sale => {
      const startDateStr = typeof sale.startDate === 'string' ? sale.startDate : sale.date;
      const endDateStr = typeof sale.endDate === 'string' ? sale.endDate : sale.date;
      const createdAtStr = typeof sale.createdAt === 'string' ? sale.createdAt : sale.date;
      const updatedAtStr = typeof sale.updatedAt === 'string' ? sale.updatedAt : sale.date;

      // Normalizar legado: algumas tasks antigas podem ter task_type = "visita"
      const normalizedSaleTaskType = (sale.taskType === 'visita' ? 'prospection' : sale.taskType) as string;

      return {
        id: sale.taskId,
        name: sale.clientName,
        client: sale.clientName,
        responsible: sale.responsible,
        filial: sale.filial,
        taskType: (normalizedSaleTaskType as "checklist" | "ligacao" | "prospection") || 'prospection',
        status: sale.status || 'active',
        isProspect: sale.isProspect,
        salesConfirmed: sale.salesConfirmed,
        salesType: sale.salesStatus,
        salesValue: sale.totalValue,
        partialSalesValue: sale.partialValue || 0,
        createdAt: parseLocalDate(createdAtStr),
        updatedAt: parseLocalDate(updatedAtStr),
        startDate: parseLocalDate(startDateStr),
        endDate: parseLocalDate(endDateStr),
        start_date: startDateStr.split('T')[0],
        end_date: endDateStr.split('T')[0],
        property: '',
        observations: '',
        priority: 'medium' as 'low' | 'medium' | 'high',
        startTime: '08:00',
        endTime: '18:00',
        start_time: '08:00',
        end_time: '18:00',
        createdBy: '',
        created_by: '',
        photos: [],
        documents: [],
        reminders: [],
        checklist: [],
        prospectNotes: '',
        clientcode: '',
        email: '',
        phone: '',
        familyProduct: '',
        propertyHectares: 0,
        equipmentQuantity: 0,
        equipmentList: [],
        initialKm: 0,
        finalKm: 0,
        checkInLocation: null
      } as Task;
    });

    // Adicionar opportunities standalone (sem task correspondente)
    const taskIds = new Set(tasksFromSales.map(t => t.id));

    // Atividade selecionada deve filtrar opportunities standalone também (senão "vaza" visita quando seleciona ligação)
    const activityMap: Record<string, string[]> = {
      field_visit: ['prospection'],
      ligacao: ['ligacao'],
      checklist: ['checklist'],
    };
    const allowedActivityTypes = selectedActivity !== 'all'
      ? (activityMap[selectedActivity] || [selectedActivity])
      : null;

    const standaloneOpportunities = (opportunitiesData || [])
      .filter(opp => {
        // Filtrar opportunities que não têm task correspondente ou cuja task não está nos dados carregados
        const isStandalone = !opp.task_id || !taskIds.has(opp.task_id);
        if (!isStandalone) return false;
        if (selectedClient && !matchesClient(selectedClient, null, (opp as any).cliente_nome)) return false;
        const linkedTaskDate = (opp as any).tasks?.created_at;
        if (selectedPeriod !== 'all' && linkedTaskDate) {
          const cutoff = new Date();
          cutoff.setDate(cutoff.getDate() - parseInt(selectedPeriod));
          if (new Date(linkedTaskDate) < cutoff) return false;
        }

        if (!allowedActivityTypes) return true;

        const oppTaskTypeRaw = ((opp as any).tasks?.task_type as string | undefined);
        const oppTaskType = oppTaskTypeRaw === 'visita' ? 'prospection' : oppTaskTypeRaw;
        return oppTaskType ? allowedActivityTypes.includes(oppTaskType) : false;
      })
      .map(opp => {
        const createdAtStr = opp.data_criacao || opp.created_at;
        const createdAt = parseLocalDate(createdAtStr);

        // CRITICAL FIX: Use task_id when available, not opportunity id
        // The modal expects a task ID, not an opportunity ID
        // Get responsible + task_type from joined task data
        const taskData = (opp as any).tasks;
        const responsible = taskData?.responsible || '-';
        const oppTaskTypeRaw = (taskData?.task_type as string | undefined);
        const oppTaskType = oppTaskTypeRaw === 'visita' ? 'prospection' : oppTaskTypeRaw;

        return {
          id: opp.task_id || opp.id, // Use task_id if available
          opportunityId: opp.id, // Keep opportunity ID for reference
          name: opp.cliente_nome,
          client: opp.cliente_nome,
          responsible: responsible,
          filial: opp.filial || '',
          taskType: (oppTaskType as "checklist" | "ligacao" | "prospection") || 'prospection',
          status: 'pending' as 'closed' | 'completed' | 'in_progress' | 'pending',
          isProspect: opp.status === 'Prospect',
          salesConfirmed: opp.status === 'Venda Total' || opp.status === 'Venda Parcial',
          salesType: opp.status === 'Venda Total' ? 'ganho' : opp.status === 'Venda Parcial' ? 'parcial' : opp.status === 'Venda Perdida' ? 'perdido' : null,
          salesValue: opp.valor_total_oportunidade || 0,
          partialSalesValue: opp.status === 'Venda Parcial' ? opp.valor_venda_fechada || 0 : 0,
          createdAt: createdAt,
          updatedAt: parseLocalDate(opp.updated_at || createdAtStr),
          startDate: createdAt,
          endDate: createdAt,
          start_date: createdAtStr.split('T')[0],
          end_date: createdAtStr.split('T')[0],
          property: '',
          observations: `Opportunity - ${opp.status}`,
          priority: 'medium' as 'low' | 'medium' | 'high',
          startTime: '08:00',
          endTime: '18:00',
          start_time: '08:00',
          end_time: '18:00',
          createdBy: '',
          created_by: '',
          photos: [],
          documents: [],
          reminders: [],
          checklist: [],
          prospectNotes: '',
          clientcode: '',
          email: '',
          phone: '',
          familyProduct: '',
          propertyHectares: 0,
          equipmentQuantity: 0,
          equipmentList: [],
          initialKm: 0,
          finalKm: 0,
          checkInLocation: null
        } as Task;
      });

    const all = [...tasksFromSales, ...standaloneOpportunities];
    if (selectedDivisional === 'all') return all;
    return all.filter(t => divisionalOfFilial(getFilialNameRobust(t.filial, filiais)) === selectedDivisional);
  }, [filteredSalesData, opportunitiesData, selectedActivity, selectedClient, selectedPeriod, selectedDivisional, filiais]);

  // Auditoria JD: classificação no servidor (respeita o acesso do usuário)
  const checklistIds = useMemo(
    () => [...new Set(filteredTasks.filter(t => t.taskType === 'checklist').map(t => t.id).filter(Boolean))].sort(),
    [filteredTasks],
  );
  const { data: jdMap, isLoading: isLoadingJd } = useQuery({
    queryKey: ['jd-classify-report', checklistIds],
    queryFn: () => classifyChecklistTasks(checklistIds),
    enabled: activeView === 'coverage' && checklistIds.length > 0,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const reportTasks = useMemo(() => {
    if (jdFilter === 'all') return filteredTasks;
    return filteredTasks.filter(t => t.taskType === 'checklist' && jdMap?.get(t.id) === jdFilter);
  }, [filteredTasks, jdFilter, jdMap]);

  const sortedReportTasks = useMemo(() => {
    if (!reportSort) return reportTasks;
    const get = (t: Task): string | number => {
      const opp = opportunityValues.get(t.id) as any;
      switch (reportSort.key) {
        case 'client': return t.client || '';
        case 'responsible': return t.responsible || '';
        case 'filial': return getFilialNameRobust(t.filial, filiais) || '';
        case 'opp': return getSalesValueAsNumber(opp?.valor_total_oportunidade) || getSalesValueAsNumber(t.salesValue) || 0;
        case 'sold': return getSalesValueAsNumber(opp?.valor_venda_fechada) || (t.salesType === 'parcial' ? (t.partialSalesValue || 0) : t.salesConfirmed && t.salesType === 'ganho' ? getSalesValueAsNumber(t.salesValue) || 0 : 0);
        default: return new Date(t.createdAt as any).getTime() || 0;
      }
    };
    return sortRows(reportTasks, get, reportSort.dir);
  }, [reportTasks, reportSort, opportunityValues, filiais]);

  // Total dos registros após todos os filtros, não apenas da primeira página.
  const totalCount = filteredTasks.length;

  // Calculate hierarchical funnel data
  const funnelData = useMemo(() => {
    // FILTRAR POR ATIVIDADE PRIMEIRO (básico mas crítico)
    let tasksToAnalyze = filteredTasks;
    
    if (selectedActivity && selectedActivity !== 'all') {
      const activityMap: Record<string, string[]> = {
        field_visit: ['prospection'],
        ligacao: ['ligacao'],
        checklist: ['checklist'],
      };
      const allowedTypes = activityMap[selectedActivity] || [selectedActivity];
      tasksToAnalyze = filteredTasks.filter(t => allowedTypes.includes(t.taskType));
    }

    // PROSPECÇÕES (primeira seção)
    const prospeccoesAbertas = tasksToAnalyze.filter(task => task.isProspect && !task.salesConfirmed);
    const prospeccoesFechadas = tasksToAnalyze.filter(task => task.isProspect && task.salesType === 'ganho');
    const prospeccoesPerdidas = tasksToAnalyze.filter(task => task.isProspect && task.salesType === 'perdido');

    // CONTATOS COM CLIENTES (segunda seção)
    const visitas = tasksToAnalyze.filter(task => task.taskType === 'prospection');
    const checklists = tasksToAnalyze.filter(task => task.taskType === 'checklist');
    const ligacoes = tasksToAnalyze.filter(task => task.taskType === 'ligacao');

    // VENDAS (terceira seção)
    const vendasTotal = tasksToAnalyze.filter(task => task.salesConfirmed && task.salesType === 'ganho');
    const vendasParcial = tasksToAnalyze.filter(task => task.salesConfirmed && task.salesType === 'parcial');
    const totalProspeccoes = prospeccoesAbertas.length + prospeccoesFechadas.length + prospeccoesPerdidas.length;
    const totalContatos = visitas.length + checklists.length + ligacoes.length;
    const totalVendas = vendasTotal.length + vendasParcial.length;
    const taxaConversao = totalContatos > 0 ? totalVendas / totalContatos * 100 : 0;
    return {
      // Prospecções (primeira seção)
      prospeccoesAbertas: {
        count: prospeccoesAbertas.length,
        value: prospeccoesAbertas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      prospeccoesFechadas: {
        count: prospeccoesFechadas.length,
        value: prospeccoesFechadas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      prospeccoesPerdidas: {
        count: prospeccoesPerdidas.length,
        value: prospeccoesPerdidas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      totalProspeccoes,
      // Contatos com clientes (segunda seção)
      visitas: {
        count: visitas.length,
        value: visitas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      checklists: {
        count: checklists.length,
        value: checklists.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      ligacoes: {
        count: ligacoes.length,
        value: ligacoes.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      totalContatos,
      // Vendas (terceira seção)
      vendasTotal: {
        count: vendasTotal.length,
        value: vendasTotal.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      vendasParcial: {
        count: vendasParcial.length,
        value: vendasParcial.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      totalVendas,
      // Taxa de conversão
      taxaConversao,
      // Legacy data for compatibility
      contacts: {
        count: totalContatos,
        value: visitas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0) +
               checklists.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0) +
               ligacoes.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      prospects: {
        count: prospeccoesAbertas.length,
        value: prospeccoesAbertas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      sales: {
        count: vendasTotal.length,
        value: vendasTotal.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      partialSales: {
        count: vendasParcial.length,
        value: vendasParcial.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      },
      lostSales: {
        count: prospeccoesPerdidas.length,
        value: prospeccoesPerdidas.reduce((sum, task) => sum + calculateTaskSalesValue(task), 0)
      }
    };
  }, [filteredTasks, selectedActivity]);

  // Memoized function to get filial name to prevent excessive recalculations
  const getFilialName = useCallback((filialValue: string | null | undefined) => {
    return getFilialNameRobust(filialValue, filiais);
  }, [filiais]);

  // Calculate coverage data
  const coverageData = useMemo((): CoverageData[] => {
    const consultantStats = new Map<string, {
      filial: string;
      totalClients: Set<string>;
      visitedClients: Set<string>;
    }>();
    filteredTasks.forEach(task => {
      const key = `${task.responsible}-${task.filial || 'Sem Filial'}`;
      if (!consultantStats.has(key)) {
        consultantStats.set(key, {
          filial: task.filial || 'Sem Filial',
          totalClients: new Set(),
          visitedClients: new Set()
        });
      }
      const stats = consultantStats.get(key)!;
      stats.totalClients.add(task.client);
      if (task.status === 'completed') {
        stats.visitedClients.add(task.client);
      }
    });
    return Array.from(consultantStats.entries()).map(([key, stats]) => {
      const consultant = key.split('-')[0];
      const totalClients = stats.totalClients.size;
      const visitedClients = stats.visitedClients.size;
      return {
        consultant,
        filial: getFilialName(stats.filial),
        totalClients,
        visitedClients,
        coverage: totalClients > 0 ? visitedClients / totalClients * 100 : 0
      };
    });
  }, [filteredTasks, getFilialName]);

  // Calculate client details - usa dados independentes quando na aba details
  const clientDetails = useMemo((): ClientDetails[] => {
    // Usar dados da query independente quando na aba details
    const dataSource = activeView === 'details' ? (clientDetailsData || []) : filteredTasks;
    
    const clientStats = new Map<string, {
      filial: string;
      consultant: string;
      activities: any[];
      lastActivity: Date;
      salesValue: number;
      status: string;
    }>();
    
    dataSource.forEach(task => {
      const key = `${task.client}-${task.filial || 'Sem Filial'}`;
      if (!clientStats.has(key)) {
        clientStats.set(key, {
          filial: task.filial || 'Sem Filial',
          consultant: task.responsible,
          activities: [],
          lastActivity: parseLocalDate(task.createdAt),
          salesValue: 0,
          status: 'Sem venda'
        });
      }
      const stats = clientStats.get(key)!;
      stats.activities.push(task);
      const taskDate = parseLocalDate(task.createdAt);
      if (taskDate > stats.lastActivity) {
        stats.lastActivity = taskDate;
      }
      if (task.salesConfirmed) {
        stats.salesValue += typeof task.salesValue === 'number' ? task.salesValue : calculateTaskSalesValue(task);
        if (task.salesType === 'ganho') {
          stats.status = 'Venda Total';
        } else if (task.salesType === 'parcial') {
          stats.status = 'Venda Parcial';
        } else if (task.salesType === 'perdido') {
          stats.status = 'Venda Perdida';
        }
      } else if (task.isProspect) {
        stats.status = 'Prospect';
      }
    });
    return Array.from(clientStats.entries()).map(([key, stats]) => ({
      client: key.split('-')[0],
      filial: getFilialName(stats.filial),
      consultant: stats.consultant,
      totalActivities: stats.activities.length,
      lastActivity: stats.lastActivity,
      salesValue: stats.salesValue,
      status: stats.status
    })).sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
  }, [activeView, clientDetailsData, filteredTasks, getFilialName]);

  const sortedClientDetails = useMemo(() => {
    if (!detailsSort) return clientDetails;
    const get = (c: ClientDetails) => detailsSort.key === 'activities' ? c.totalActivities : detailsSort.key === 'value' ? c.salesValue : c.lastActivity.getTime();
    return sortRows(clientDetails, get, detailsSort.dir);
  }, [clientDetails, detailsSort]);

  // Get detailed data for tables
  const getDetailedData = useCallback((section: string) => {
    switch (section) {
      case 'contacts':
        return filteredTasks.filter(task => task.taskType === 'ligacao');
      case 'prospects':
        return filteredTasks.filter(task => task.isProspect);
      case 'sales':
        return filteredTasks.filter(task => task.salesConfirmed && task.salesType === 'ganho');
      case 'partialSales':
        return filteredTasks.filter(task => task.salesConfirmed && task.salesType === 'parcial');
      case 'lostSales':
        return filteredTasks.filter(task => task.salesConfirmed && task.salesType === 'perdido');
      default:
        return [];
    }
  }, [filteredTasks]);
  const toggleSection = (section: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };
  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8'];

  // Handler para abrir o modal de edição
  const handleEditTask = useCallback((task: Task) => {
    console.log('🔧 SalesFunnel: Abrindo modal de edição para task:', {
      taskId: task.id, 
      client: task.client,
      hasId: !!task.id,
      modalOpen: isEditModalOpen
    });
    setSelectedTask(task);
    setIsEditModalOpen(true);
    console.log('🔧 SalesFunnel: Estado após abrir modal:', {
      selectedTask: !!task,
      isEditModalOpen: true
    });
  }, [isEditModalOpen]);

  // Handler para fechar o modal de edição
  const handleCloseEditModal = useCallback(() => {
    console.log('🔧 SalesFunnel: Fechando modal de edição');
    setIsEditModalOpen(false);
    setSelectedTask(null);
  }, []);

  // Handler para atualização de task
  const handleTaskUpdate = useCallback(async () => {
    console.log('🔄 SalesFunnel: Callback onTaskUpdate chamado, forçando atualização');
    await queryClient.invalidateQueries({
      queryKey: ['tasks-optimized']
    });
    await queryClient.invalidateQueries({
      queryKey: ['infinite-sales-data']
    });
    await queryClient.invalidateQueries({
      queryKey: ['sales-metrics']
    });
    await refetchSales();
  }, [queryClient, refetchSales]);

  // Handler para excluir tarefa (apenas ADMIN)
  const handleDeleteTask = async () => {
    if (!taskToDelete) return;

    try {
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', taskToDelete.id);

      if (error) throw error;

      toast.success('Tarefa excluída com sucesso');
      setTaskToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['sales-data'] });
      await queryClient.invalidateQueries({ queryKey: ['infinite-sales-data'] });
      await queryClient.invalidateQueries({ queryKey: ['consolidated-sales-metrics'] });
      await queryClient.invalidateQueries({ queryKey: ['tasks-optimized'] });
      await refetchSales();
    } catch (error: any) {
      console.error('Erro ao excluir tarefa:', error);
      toast.error(error.message || 'Erro ao excluir tarefa');
      setTaskToDelete(null);
    }
  };

  const funnelStageRecords = recordsForStage(filteredTasks, funnelStage, funnelStage === 'contacts' ? funnelActivity : null);
  const funnelRows: FunnelRow[] = funnelStageRecords.slice(0, funnelLimit).map((task, i) => {
    const opp = opportunityValues.get(task.id);
    const sold = opp?.valor_venda_fechada
      ?? (task.salesType === 'parcial' ? task.partialSalesValue || 0 : task.salesConfirmed && task.salesType === 'ganho' ? calculateTaskSalesValue(task) : 0);
    const status = opp?.status || (task.salesType === 'ganho' ? 'Venda Total' : task.salesType === 'parcial' ? 'Venda Parcial'
      : task.salesType === 'perdido' ? 'Venda Perdida' : task.isProspect ? 'Prospect' : 'Sem oportunidade');
    return {
      key: `${task.id}-${(task as any).opportunityId ?? ''}-${i}`,
      client: task.client,
      seller: task.responsible || '-',
      filial: getFilialName(task.filial),
      type: task.taskType === 'prospection' ? 'Visita' : task.taskType === 'ligacao' ? 'Ligação' : task.taskType === 'checklist' ? 'Checklist' : transferTypeLabel(task.taskType),
      opportunityValue: opp?.valor_total_oportunidade ?? calculateTaskSalesValue(task),
      soldValue: sold,
      status,
      date: formatDateDisplay(task.createdAt),
      onView: () => { setSelectedTask(task); setIsTaskVisualizationOpen(true); },
    };
  });
  const displayLimit = () => itemsPerPage === 'all' ? Number.MAX_SAFE_INTEGER : parseInt(itemsPerPage);
  useEffect(() => { setFunnelLimit(displayLimit()); }, [itemsPerPage]);
  const funnelHasMore = funnelStageRecords.length > funnelLimit;
  const selectFunnelStage = (s: FunnelStage) => { setFunnelStage(s); setFunnelLimit(displayLimit()); if (s !== 'contacts') setFunnelActivity(null); };
  const renderFunnelView = () => (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Funil de vendas</CardTitle></CardHeader>
        <CardContent>
          <SalesFunnelChart funnel={funnelMetrics} selected={funnelStage} onSelect={selectFunnelStage} />
          <p className="mt-3 text-xs text-muted-foreground">Clique em uma etapa para ver os registros correspondentes.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {STAGE_LABEL[funnelStage]}
            {funnelStage === 'contacts' && funnelActivity && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                · {funnelActivity === 'prospection' ? 'Visitas' : funnelActivity === 'ligacao' ? 'Ligações' : 'Checklists'}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {funnelStage === 'contacts' && (
            <ActivityBreakdown funnel={funnelMetrics} selected={funnelActivity} onSelect={(k) => { setFunnelActivity(k); setFunnelLimit(displayLimit()); }} />
          )}
          <FunnelRecords
            rows={funnelRows}
            totalAvailable={funnelStageRecords.length}
            hasMore={funnelHasMore}
            loadingMore={false}
            onLoadMore={() => setFunnelLimit(l => l + (itemsPerPage === 'all' ? 50 : parseInt(itemsPerPage)))}
          />
        </CardContent>
      </Card>
    </div>
  );

  if (isLoadingData) {
    return <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <span className="ml-2">Carregando dados de vendas...</span>
      </div>;
  }

  return <div className="space-y-6">
      {/* Header com botão de refresh */}
      <div className="flex flex-col space-y-4 md:flex-row md:items-center md:justify-between md:space-y-0">
        <div>
          <h1 className="text-3xl font-bold">Análise Gerencial</h1>
          <p className="text-muted-foreground">Análise de performance comercial e cobertura de carteira</p>
          <p className="text-sm text-muted-foreground mt-1">
            {totalCount} registros | {filiais.length} filiais
          </p>
        </div>
        
        <div className="flex items-center space-x-2">
          <Button variant="outline" size="sm" onClick={handleClearFilters}>
            <Trash2 className="h-4 w-4 mr-2" />
            Limpar
          </Button>
          <Button variant="outline" size="sm" onClick={forceRefresh} disabled={isLoadingData}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isLoadingData ? 'animate-spin' : ''}`} />
            Recarregar Dados
          </Button>
        </div>
      </div>

      {/* Filtros encadeados: Período → Divisional → Filial → Função → Usuário → Filial Atendida → Atividade → Cliente → Exibir */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-4">
        <div>
          <label className="text-sm font-medium mb-2 block">Período</label>
          <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
            <SelectTrigger><SelectValue placeholder="Selecione o período" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os períodos</SelectItem>
              <SelectItem value="7">Últimos 7 dias</SelectItem>
              <SelectItem value="15">Últimos 15 dias</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="90">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Divisional</label>
          <Select value={selectedDivisional} onValueChange={(v) => {
            setSelectedDivisional(v as 'all' | CrmDivisional);
            setSelectedFiliais(null);
            setSelectedFunctions(null);
            consultantExplicitRef.current = false;
            setSelectedConsultant('all');
          }}>
            <SelectTrigger className={selectedDivisional !== 'all' ? 'border-primary' : ''}><SelectValue placeholder="Todas" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as divisionais</SelectItem>
              {CRM_DIVISIONAIS.filter(d => scopedFiliais.some(f => divisionalOfFilial(f.nome) === d)).map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Filial</label>
          <MultiCheckFilter
            label="Filiais"
            allLabel={selectedDivisional === 'all' ? 'Todas as filiais' : `Todas de ${selectedDivisional}`}
            options={divisionalFiliais.map(f => ({ value: f.id, label: f.nome }))}
            selected={effectiveFilialIds}
            onChange={next => { setSelectedFiliais(next); setSelectedFunctions(null); consultantExplicitRef.current = false; setSelectedConsultant('all'); }}
            searchable
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Função</label>
          <MultiCheckFilter
            label="Funções"
            allLabel="Todas as funções"
            options={functionOptions.map(fn => ({ value: fn, label: SELLER_FUNCTION_LABELS[fn] }))}
            selected={effectiveFunctions}
            onChange={next => { setSelectedFunctions(next as SellerFunction[]); consultantExplicitRef.current = false; setSelectedConsultant('all'); }}
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Usuário</label>
          <Select value={selectedConsultant} onValueChange={handleConsultantChange}>
            <SelectTrigger><SelectValue placeholder="Selecione o usuário" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os usuários</SelectItem>
              {sellerOptions.map(consultant => <SelectItem key={consultant.id} value={consultant.id}>{consultant.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Filial Atendida</label>
          <MultiCheckFilter
            label="Filiais atendidas"
            allLabel="Todas"
            options={visibleFiliais.map(f => ({ value: f.id, label: f.nome }))}
            selected={selectedFiliaisAtendidas ?? visibleFiliais.map(f => f.id)}
            onChange={setSelectedFiliaisAtendidas}
            searchable
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Atividade</label>
          <Select value={selectedActivity} onValueChange={setSelectedActivity}>
            <SelectTrigger><SelectValue placeholder="Selecione a atividade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as atividades</SelectItem>
              <SelectItem value="field_visit">Visita</SelectItem>
              <SelectItem value="ligacao">Ligação</SelectItem>
              <SelectItem value="checklist">Checklist</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Cliente</label>
          <ClientFilter value={selectedClient} onChange={setSelectedClient} filialId={effectiveFilialIds.length === 1 ? effectiveFilialIds[0] : null} />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Exibir</label>
          <Select value={itemsPerPage} onValueChange={setItemsPerPage}>
            <SelectTrigger><SelectValue placeholder="Itens por página" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="20">20 itens</SelectItem>
              <SelectItem value="50">50 itens</SelectItem>
              <SelectItem value="100">100 itens</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className={`cursor-pointer transition-colors ${activeView === 'overview' ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`} onClick={() => setActiveView('overview')}>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              <span className="font-medium">Visão Geral</span>
            </div>
          </CardContent>
        </Card>

        <Card className={`cursor-pointer transition-colors ${activeView === 'funnel' ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`} onClick={() => setActiveView('funnel')}>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              <span className="font-medium">Funil de Vendas</span>
            </div>
          </CardContent>
        </Card>

        <Card className={`cursor-pointer transition-colors ${activeView === 'coverage' ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`} onClick={() => setActiveView('coverage')}>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <MapPin className="h-5 w-5 text-primary" />
              <span className="font-medium">Relatório</span>
            </div>
          </CardContent>
        </Card>

        <Card className={`cursor-pointer transition-colors ${activeView === 'details' ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`} onClick={() => setActiveView('details')}>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <Users className="h-5 w-5 text-primary" />
              <span className="font-medium">Detalhes dos Clientes</span>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* Overview */}
      {activeView === 'overview' && <div className="space-y-4"><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full bg-metric-activities" />Contatos</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tabular-nums text-metric-activities">{overviewMetrics.contacts.count.toLocaleString('pt-BR')}</div>
              <p className="text-sm font-semibold tabular-nums text-foreground/85">
                {formatSalesValue(overviewMetrics.contacts.value)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full bg-metric-clients" />Prospects</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tabular-nums text-metric-clients">{overviewMetrics.prospects.count.toLocaleString('pt-BR')}</div>
              <p className="text-sm font-semibold tabular-nums text-foreground/85">
                {formatSalesValue(overviewMetrics.prospects.value)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full bg-metric-visits" />Vendas</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tabular-nums text-metric-visits">{overviewMetrics.sales.count.toLocaleString('pt-BR')}</div>
              <p className="text-sm font-semibold tabular-nums text-foreground/85">
                {formatSalesValue(overviewMetrics.sales.value)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full bg-metric-calls" />Vendas Parciais</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tabular-nums text-metric-calls">{overviewMetrics.partialSales.count.toLocaleString('pt-BR')}</div>
              <p className="text-sm font-semibold tabular-nums text-foreground/85">
                {formatSalesValue(overviewMetrics.partialSales.value)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full bg-metric-lost" />Vendas Perdidas</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tabular-nums text-metric-lost">{overviewMetrics.lostSales.count.toLocaleString('pt-BR')}</div>
              <p className="text-sm font-semibold tabular-nums text-foreground/85">
                {formatSalesValue(overviewMetrics.lostSales.value)}
              </p>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardContent className="grid grid-cols-2 gap-4 p-4 md:grid-cols-4">
            {[
              { label: 'Em prospecção', value: overviewMetrics.prospects.value, tone: 'text-metric-clients' },
              { label: 'Vendido (total)', value: overviewMetrics.sales.value, tone: 'text-metric-visits' },
              { label: 'Vendido (parcial)', value: overviewMetrics.partialSales.value, tone: 'text-metric-calls' },
              { label: 'Perdido', value: overviewMetrics.lostSales.value, tone: 'text-metric-lost' },
            ].map(i => (
              <div key={i.label} className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{i.label}</p>
                <p className={`truncate text-lg font-bold tabular-nums ${i.tone}`}>{formatSalesValue(i.value)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        </div>}

      {/* Hierarchical Funnel View */}
      {activeView === 'funnel' && renderFunnelView()}

      {/* Relatório View */}
      {activeView === 'coverage' && <Card>
          <CardHeader>
            <CardTitle>Relatório de Oportunidades</CardTitle>
            <p className="text-sm text-muted-foreground">
              Visualizar relatórios detalhados de oportunidades de venda
            </p>
          </CardHeader>
          <CardContent>
            <div className="mb-4 max-w-xs">
              <label className="text-sm font-medium mb-2 block">Situação JD</label>
              <Select value={jdFilter} onValueChange={(v) => { setJdFilter(v); setDisplayPage(1); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="ok">OK — Primeiro registro</SelectItem>
                  <SelectItem value="duplicado">Duplicado</SelectItem>
                  <SelectItem value="sem_chassi">Sem chassi</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortHead label="Cliente" k="client" sort={reportSort} onSort={setReportSort} />
                  <SortHead label="Vendedor" k="responsible" sort={reportSort} onSort={setReportSort} />
                  <SortHead label="Filial" k="filial" sort={reportSort} onSort={setReportSort} />
                  <TableHead className="whitespace-nowrap">Tipo</TableHead>
                  <SortHead label="Valor Oportunidade" k="opp" sort={reportSort} onSort={setReportSort} align="right" />
                  <SortHead label="Valor Venda Fechada" k="sold" sort={reportSort} onSort={setReportSort} align="right" />
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                  <SortHead label="Data Criação" k="date" sort={reportSort} onSort={setReportSort} />
                  <TableHead className="whitespace-nowrap">Situação JD</TableHead>
                  <TableHead className="whitespace-nowrap">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(itemsPerPage === 'all' ? sortedReportTasks : sortedReportTasks.slice(0, parseInt(itemsPerPage) * displayPage)).map((task) => {
                  // Get opportunity values for this task.
                  // FIX: se a opportunity estiver com valor_total_oportunidade = 0 (ex.: Venda Perdida),
                  // usar o valor vindo dos dados da task/listagem (mesmo valor que aparece no modal).
                  const fallbackOppValues = {
                    valor_total_oportunidade: getSalesValueAsNumber(task.salesValue) || 0,
                    valor_venda_fechada: task.salesType === 'parcial'
                      ? (task.partialSalesValue || 0)
                      : task.salesConfirmed && task.salesType === 'ganho'
                        ? getSalesValueAsNumber(task.salesValue) || 0
                        : 0,
                    status: task.salesConfirmed
                      ? (task.salesType === 'ganho' ? 'Ganho' : task.salesType === 'parcial' ? 'Parcial' : 'Perdido')
                      : 'Prospect'
                  };

                  const oppFromMap = opportunityValues.get(task.id);
                  const oppValues = oppFromMap
                    ? {
                        ...oppFromMap,
                        valor_total_oportunidade:
                          getSalesValueAsNumber((oppFromMap as any).valor_total_oportunidade) ||
                          fallbackOppValues.valor_total_oportunidade,
                      }
                    : fallbackOppValues;
                  
                  return (
                    <TableRow key={task.id}>
                      <TableCell className="font-medium min-w-[180px]">{task.client}</TableCell>
                      <TableCell className="whitespace-nowrap">{task.responsible}</TableCell>
                      <TableCell className="whitespace-nowrap">{getFilialName(task.filial)}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {task.taskType === 'prospection' ? 'Visita' : 
                           task.taskType === 'ligacao' ? 'Ligação' : 
                           task.taskType === 'checklist' ? 'Checklist' : transferTypeLabel(task.taskType)}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium whitespace-nowrap text-right tabular-nums">
                        {formatSalesValue(oppValues.valor_total_oportunidade)}
                      </TableCell>
                      <TableCell className="font-semibold whitespace-nowrap text-right tabular-nums text-metric-visits">
                        {formatSalesValue(oppValues.valor_venda_fechada)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={task.salesConfirmed ? 'default' : 'secondary'}>
                          {oppValues.status || (task.salesConfirmed ? 'Fechada' : 'Em andamento')}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDateDisplay(task.createdAt)}</TableCell>
                      <TableCell>
                        {task.taskType === 'checklist' ? (() => {
                          const st = jdMap?.get(task.id);
                          if (!st) return <span className="text-xs text-muted-foreground">{isLoadingJd ? '...' : '—'}</span>;
                          return <Badge variant={jdVariant(st)} className="whitespace-nowrap">{jdLabel(st)}</Badge>;
                        })() : <span className="text-xs text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell>
                        <div className="flex space-x-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedTask(task);
                              setIsTaskVisualizationOpen(true);
                            }}
                            className="flex items-center space-x-1"
                          >
                            <Eye className="h-4 w-4" />
                            <span>Ver</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleEditTask(task)}
                            className="flex items-center space-x-1"
                          >
                            <Edit className="h-4 w-4" />
                            <span>Editar</span>
                          </Button>
                          {isAdmin && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => setTaskToDelete({ id: task.id, name: task.client })}
                              className="flex items-center space-x-1"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span>Excluir</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
            
            <div className="mt-4 text-center space-y-2">
              {(() => {
                const shown = itemsPerPage === 'all'
                  ? reportTasks.length
                  : Math.min(parseInt(itemsPerPage) * displayPage, reportTasks.length);
                const hasMoreLoaded = shown < reportTasks.length;
                const hasMoreBackend = hasNextPage;
                return (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Mostrando {shown} de {reportTasks.length} oportunidades{hasMoreBackend && selectedDivisional === 'all' ? ` (${totalCount} disponíveis)` : hasMoreBackend ? ' carregadas da divisional' : ''}.
                      {(hasMoreLoaded || hasMoreBackend) && ' Use os filtros para refinar a busca.'}
                    </p>
                    {(hasMoreLoaded || hasMoreBackend) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isFetchingNextPage}
                        onClick={() => {
                          if (hasMoreLoaded) {
                            setDisplayPage(p => p + 1);
                          } else if (hasMoreBackend) {
                            fetchNextPage();
                            setDisplayPage(p => p + 1);
                          }
                        }}
                      >
                        {isFetchingNextPage ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Carregando mais...
                          </>
                        ) : (
                          'Carregar mais oportunidades'
                        )}
                      </Button>
                    )}
                  </>
                );
              })()}
            </div>
            
            {/* Observer para scroll infinito */}
            <div ref={observerTarget} className="h-4" />
          </CardContent>
        </Card>}

      {/* Details View */}
      {activeView === 'details' && <Card>
          <CardHeader>
            <CardTitle>Detalhes dos Clientes</CardTitle>
            <p className="text-sm text-muted-foreground">
              Visualizar atividades e vendas por cliente
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Filial</TableHead>
                  <TableHead>Consultor</TableHead>
                  <SortHead label="Atividades" k="activities" sort={detailsSort} onSort={setDetailsSort} align="right" />
                  <SortHead label="Última Atividade" k="last" sort={detailsSort} onSort={setDetailsSort} />
                  <SortHead label="Valor de Vendas" k="value" sort={detailsSort} onSort={setDetailsSort} align="right" />
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(itemsPerPage === 'all' ? sortedClientDetails : sortedClientDetails.slice(0, parseInt(itemsPerPage))).map((client, index) => <TableRow key={index} className="[&>td]:py-2">
                    <TableCell className="font-medium leading-tight">{client.client}</TableCell>
                    <TableCell className="whitespace-nowrap">{client.filial}</TableCell>
                    <TableCell className="whitespace-nowrap">{client.consultant}</TableCell>
                    <TableCell className="text-right tabular-nums">{client.totalActivities}</TableCell>
                    <TableCell className="whitespace-nowrap">{client.lastActivity.toLocaleDateString('pt-BR')}</TableCell>
                    <TableCell className={`whitespace-nowrap text-right tabular-nums font-semibold ${client.salesValue > 0 ? 'text-metric-visits' : 'text-muted-foreground'}`}>{formatSalesValue(client.salesValue)}</TableCell>
                    <TableCell>
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[client.status] ?? 'bg-muted text-muted-foreground'}`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {client.status}
                      </span>
                    </TableCell>
                  </TableRow>)}
              </TableBody>
            </Table>
            </div>
            
            <div className="mt-4 text-center">
              <p className="text-sm text-muted-foreground">
                Mostrando {Math.min(itemsPerPage === 'all' ? clientDetails.length : parseInt(itemsPerPage), clientDetails.length)} de {clientDetailsTotalCount} registros
              </p>
            </div>
          </CardContent>
        </Card>}


      {/* Modals */}
      {selectedTask && <OpportunityDetailsModal task={selectedTask} isOpen={isModalOpen} onClose={() => {
      setIsModalOpen(false);
      setSelectedTask(null);
    }} onTaskUpdated={updatedTask => {
      console.log('📋 FUNNEL: Task atualizada recebida:', updatedTask);
      setSelectedTask(updatedTask);
      refetchSales();
    }} />}
      
      {selectedTask && <OpportunityReport task={selectedTask} isOpen={isVisualizationModalOpen} onClose={() => {
      setIsVisualizationModalOpen(false);
      setSelectedTask(null);
    }} />}
      
      <TaskEditModal 
        taskId={selectedTask?.id || null} 
        isOpen={isEditModalOpen} 
        onClose={handleCloseEditModal}
        onTaskUpdate={handleTaskUpdate}
      />

      {/* Task Form Visualization Modal */}
      <TaskFormVisualization
        task={selectedTask}
        isOpen={isTaskVisualizationOpen}
        onClose={() => {
          setIsTaskVisualizationOpen(false);
          setSelectedTask(null);
        }}
      />

      {/* Modal de Confirmação de Exclusão */}
      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a tarefa "{taskToDelete?.name}"? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTask} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Observador para scroll infinito */}
      <div ref={observerTarget} className="h-4" />
    </div>;
};

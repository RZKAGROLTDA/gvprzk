import { currentActiveFilialId } from '@/lib/activeFilial';
import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { fetchTaskMedia, taskMediaQueryKey } from '@/lib/taskMedia';

export interface TaskEditData {
  // Unified task data from tasks table
  id: string;
  cliente_nome: string;
  cliente_email: string;
  filial: string;
  filialAtendida?: string;
  notas: string;
  observations?: string;
  vendedor_id: string;
  data: Date;
  tipo: string;
  task_type?: string;

  // Additional task data
  name?: string;
  responsible?: string;
  contactName?: string;
  contactFunction?: string;
  property?: string;
  phone?: string;
  clientCode?: string;
  taskType?: string;
  priority?: string;
  startDate?: Date;
  endDate?: Date;
  startTime?: string;
  endTime?: string;
  familyProduct?: string;
  equipmentQuantity?: number;
  propertyHectares?: number;

  // Extra fields needed by "visualizar" modal (keeps same load source as editar)
  status?: string;
  is_prospect?: boolean | null;
  photos?: string[];
  documents?: string[];
  check_in_location?: any;
  initialKm?: number | null;
  finalKm?: number | null;
  equipment_list?: any;

  // Prospect/loss reason data
  prospectNotes?: string;
  prospectNotesJustification?: string;

  // Sales data
  sales_confirmed?: boolean;
  sales_type?: string;
  sales_value?: number;
  partial_sales_value?: number;

  // Technical visit data
  technical_funnel_stage?: string | null;
  technical_category?: string | null;
  technical_visit_data?: any;
  opportunity_interest?: string | null;
  opportunity_urgency?: string | null;
  opportunity_impact?: string | null;
  opportunity_closing?: string | null;
  sales_estimate?: any;
  next_action?: string | null;
  next_action_date?: string | null;

  // Opportunity data
  opportunity?: {
    id: string;
    status: string;
    valor_total_oportunidade: number;
    valor_venda_fechada: number;
  };

  // Opportunity items
  items: Array<{
    id: string;
    produto: string;
    sku: string;
    qtd_ofertada: number;
    qtd_vendida: number;
    preco_unit: number;
    subtotal_ofertado: number;
    subtotal_vendido: number;
  }>;

  // Original products for name mapping
  originalProducts?: Array<{
    id: string;
    name: string;
    category: string;
  }>;
}

export const useTaskEditData = (taskId: string | null) => {
  const [data, setData] = useState<TaskEditData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Force clear data when taskId or user changes to avoid stale cache
  useEffect(() => {
    setData(null);
    setError(null);
  }, [taskId, user?.id]);

  const fetchTaskData = async () => {
    if (!taskId || !user?.id) {
      return;
    }
    
    setLoading(true);
    setError(null);

    try {
      // Verificar sessão - só refrescar se estiver próximo de expirar
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('Sessão expirada. Faça login novamente.');
      }
      const fiveMinutes = 5 * 60 * 1000;
      if (session.expires_at * 1000 - Date.now() < fiveMinutes) {
        await supabase.auth.refreshSession();
      }

      console.log('🔍 Session verified for user:', session.user.id);
      
      // OTIMIZAÇÃO Disk IO: Colunas pesadas (photos, documents, technical_visit_data)
      // NÃO são mais lidas aqui — vêm exclusivamente da RPC get_secure_task_media
      // via fetchTaskMedia, executada em paralelo abaixo.
      let { data: taskData, error: taskError } = await supabase
        .from('tasks')
        .select('id, name, responsible, contact_name, contact_function, client, clientcode, property, email, phone, propertyhectares, filial, filial_atendida, task_type, start_date, end_date, start_time, end_time, observations, priority, status, created_at, updated_at, created_by, is_prospect, sales_value, sales_confirmed, sales_type, partial_sales_value, family_product, equipment_quantity, check_in_location, initial_km, final_km, equipment_list, prospect_notes, prospect_notes_justification, technical_funnel_stage, technical_category, opportunity_interest, opportunity_urgency, opportunity_impact, opportunity_closing, sales_estimate, next_action, next_action_date')
        .eq('id', taskId)
        .maybeSingle();

      if (taskError) {
        console.error('🔍 TaskEditData - Supabase error:', taskError);
        if (taskError.message?.includes('permission') || taskError.message?.includes('policy')) {
          throw new Error('Você não tem permissão para acessar esta task');
        }
        throw new Error(`Erro ao buscar task: ${taskError.message}`);
      }

      if (!taskData) {
        // FALLBACK: buscar uma única task pela RPC (evita carregar 500 tasks)
        const { data: secureRow, error: secureError } = await supabase.rpc(
          'get_secure_task_by_id',
          { p_task_id: taskId, p_filial_id: await currentActiveFilialId() }
        );
        const foundTask = secureRow?.[0];
        if (!secureError && foundTask) {
          console.log('🔍 Task encontrada via get_secure_task_by_id');
          taskData = { ...foundTask, task_type: foundTask.task_type, start_date: foundTask.start_date, end_date: foundTask.end_date } as any;
        }
        if (!taskData) {
          throw new Error('Task não encontrada. Verifique se o ID está correto e se você tem permissão para acessá-la.');
        }
      }

      // Convert tasks table data to unified format
      const unifiedTaskData = {
        id: taskData.id,
        cliente_nome: taskData.client,
        cliente_email: taskData.email,
        filial: taskData.filial,
        filialAtendida: taskData.filial_atendida,
        notas: taskData.observations,
        vendedor_id: taskData.created_by,
        data: taskData.start_date,
        tipo: taskData.task_type,
        created_at: taskData.created_at,
        updated_at: taskData.updated_at,
         // Include all additional task data
         name: taskData.name,
         responsible: taskData.responsible,
         contactName: (taskData as any).contact_name || undefined,
         contactFunction: (taskData as any).contact_function || undefined,
         property: taskData.property,
         phone: taskData.phone,
         clientCode: taskData.clientcode,
         taskType: taskData.task_type,
         priority: taskData.priority,
         startDate: taskData.start_date,
         endDate: taskData.end_date,
         startTime: taskData.start_time,
         endTime: taskData.end_time,
         familyProduct: taskData.family_product,
         equipmentQuantity: taskData.equipment_quantity,
         propertyHectares: taskData.propertyhectares,
         status: taskData.status,
         is_prospect: taskData.is_prospect,
         // Mídia: carregada abaixo via fetchTaskMedia — placeholders vazios até o merge
         photos: [],
         documents: [],
         check_in_location: taskData.check_in_location,
         initialKm: taskData.initial_km,
         finalKm: taskData.final_km,
         equipment_list: taskData.equipment_list,
         // Sales data
         sales_confirmed: taskData.sales_confirmed,
         sales_type: taskData.sales_type,
         sales_value: taskData.sales_value,
         partial_sales_value: taskData.partial_sales_value,
         // Prospect/loss reason data
         prospectNotes: taskData.prospect_notes || '',
         prospectNotesJustification: taskData.prospect_notes_justification || '',
         // Technical visit fields
         technical_funnel_stage: taskData.technical_funnel_stage || null,
         technical_category: taskData.technical_category || null,
         technical_visit_data: null, // preenchido via fetchTaskMedia
         opportunity_interest: taskData.opportunity_interest || null,
         opportunity_urgency: taskData.opportunity_urgency || null,
         opportunity_impact: taskData.opportunity_impact || null,
         opportunity_closing: taskData.opportunity_closing || null,
         sales_estimate: taskData.sales_estimate || null,
         next_action: taskData.next_action || null,
         next_action_date: taskData.next_action_date || null
       };

      // Fetch opportunity data
      // OTIMIZAÇÃO Disk IO: Selecionar apenas campos necessários
      const { data: opportunityData, error: opportunityError } = await supabase
        .from('opportunities')
        .select('id, task_id, status, valor_total_oportunidade, valor_venda_fechada, filial, cliente_nome')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (opportunityError) throw opportunityError;

      // Fetch opportunity items and products
      let itemsData = [];
      
      if (opportunityData?.id) {
        const { data: fetchedItems, error: itemsError } = await supabase
          .from('opportunity_items')
          .select('id, opportunity_id, produto, sku, qtd_ofertada, qtd_vendida, preco_unit, subtotal_ofertado, subtotal_vendido')
          .eq('opportunity_id', opportunityData.id)
          .order('produto');

        if (itemsError) throw itemsError;
        itemsData = fetchedItems || [];
        console.log('📦 ITEMS CARREGADOS DO BANCO (opportunity_items):', itemsData.map(i => ({
          id: i.id,
          produto: i.produto,
          qtd_ofertada: i.qtd_ofertada,
          qtd_vendida: i.qtd_vendida,
          preco_unit: i.preco_unit
        })));
      }

      // Fallback: quando não há opportunity_items, construir a partir de products
      if (itemsData.length === 0) {
        const { data: productsData, error: productsError } = await supabase
          .from('products')
          .select('id, task_id, name, category, selected, quantity, price')
          .eq('task_id', taskId)
          .order('name');

        if (productsError) {
          console.error('Erro buscando produtos:', productsError);
        } else if (productsData && productsData.length > 0) {
          itemsData = productsData.map(product => {
            const preco = product.price || 0;
            const qtdOfertada = product.quantity || 0;
            let qtdVendida = 0;
            if (taskData.sales_type === 'ganho' && taskData.sales_confirmed) {
              qtdVendida = qtdOfertada;
            } else if (taskData.sales_type === 'parcial' && product.selected) {
              qtdVendida = qtdOfertada;
            }
            return {
              id: product.id,
              produto: product.name,
              sku: product.category,
              qtd_ofertada: qtdOfertada,
              qtd_vendida: qtdVendida,
              preco_unit: preco,
              subtotal_ofertado: qtdOfertada * preco,  // read-only (generated column)
              subtotal_vendido: qtdVendida * preco      // read-only (generated column)
            };
          });
        }
      }
      // Quando opportunity_items existe, usa diretamente — qtd_ofertada e qtd_vendida
      // são preservados como salvos (o save nunca mais sobrescreve qtd_ofertada).

      // Buscar produtos originais para mapeamento de nomes
      // + carregar mídia pesada em paralelo via RPC segura (compartilha cache com useTaskMedia)
      const [{ data: originalProducts }, media] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, category')
          .eq('task_id', taskId),
        queryClient.fetchQuery({
          queryKey: taskMediaQueryKey(taskId),
          queryFn: () => fetchTaskMedia(taskId),
          staleTime: 5 * 60 * 1000,
        }),
      ]);

      const fullData = {
        ...unifiedTaskData,
        photos: media.photos,
        documents: media.documents,
        technical_visit_data: media.technicalVisitData,
        opportunity: opportunityData,
        items: itemsData || [],
        originalProducts: originalProducts || []
      };

      setData(fullData as any);

    } catch (err: any) {
      setError(err.message);
      toast.error('Erro ao carregar dados da task');
    } finally {
      setLoading(false);
    }
  };

  // opportunityId: ID da oportunidade recém-criada pelo ensureOpportunity (primeiro save).
  // Necessário porque data.opportunity é null quando carregado antes da oportunidade existir.
  const updateTaskData = async (updates: any, opportunityId?: string) => {
    if (!taskId || !data) return false;

    setLoading(true);
    setError(null);

    try {
      // Update task data in unified tasks table
      if (updates.cliente_nome || updates.cliente_email || updates.filial || updates.observations || updates.task_type) {
        // Prepare task update with all fields including sales values
        const taskUpdateData: any = {
          name: updates.name || data.name,
          responsible: updates.responsible || data.responsible,
          property: updates.property || data.property,
          phone: updates.phone || data.phone,
          clientcode: updates.clientcode || data.clientCode,
          task_type: updates.task_type || data.taskType || data.tipo,
          priority: updates.priority || data.priority,
          client: updates.cliente_nome || data.cliente_nome,
          email: updates.cliente_email || data.cliente_email,
          filial: updates.filial || data.filial,
          observations: updates.observations || data.notas,
          updated_at: new Date().toISOString()
        };

        // CRÍTICO: NUNCA alterar sales_value - sempre preservar o valor original
        // sales_value não deve ser incluído no update para preservar o valor original
        if (updates.partialSalesValue !== undefined) {
          taskUpdateData.partial_sales_value = updates.partialSalesValue;
        }
        if (updates.sales_type !== undefined) {
          taskUpdateData.sales_type = updates.sales_type;
        }
        if (updates.sales_confirmed !== undefined) {
          taskUpdateData.sales_confirmed = updates.sales_confirmed;
        }
        if (updates.status !== undefined) {
          taskUpdateData.status = updates.status;
        }
        if (updates.prospect_notes !== undefined) {
          taskUpdateData.prospect_notes = updates.prospect_notes;
        }
        if (updates.prospect_notes_justification !== undefined) {
          taskUpdateData.prospect_notes_justification = updates.prospect_notes_justification;
        }

        console.log('🔍 useTaskEditData: Atualizando tasks table com:', taskUpdateData);

        const { error: taskError } = await supabase
          .from('tasks')
          .update(taskUpdateData)
          .eq('id', taskId);

        if (taskError) {
          console.error('Erro ao atualizar task:', taskError);
          throw taskError;
        } else {
          console.log('✅ useTaskEditData: Tasks table atualizada com sucesso');
        }
      }

      // REMOVIDO: Não atualizar opportunity aqui - deixar o ensureOpportunity do TaskEditModal gerenciar
      // A opportunity já é gerenciada pelo useOpportunityManager via ensureOpportunity
      
      // REMOVIDO: Criação de nova oportunidade - isso é responsabilidade do ensureOpportunity no TaskEditModal

      // Update items - upsert em batch (1 query no lugar de N queries)
      if (updates.items && updates.items.length > 0) {
        const effectiveOpportunityId = opportunityId || data.opportunity?.id;

        if (effectiveOpportunityId) {
          const { error: upsertError } = await supabase
            .from('opportunity_items')
            .upsert(
              updates.items.map(item => ({
                id:              item.id,
                opportunity_id:  effectiveOpportunityId,
                produto:         item.produto || 'Produto',
                sku:             item.sku || '',
                qtd_ofertada:    item.qtd_ofertada || 0,
                qtd_vendida:     item.qtd_vendida || 0,
                preco_unit:      item.preco_unit || 0,
                updated_at:      new Date().toISOString()
              }))
            );

          if (upsertError) {
            console.warn('Erro ao fazer upsert dos itens:', upsertError.message);
          }
        } else {
          // Fallback: atualizar products table em batch
          const productUpdates = updates.items.map(item =>
            supabase
              .from('products')
              .update({
                selected:   item.qtd_vendida > 0,
                quantity:   item.qtd_vendida > 0 ? item.qtd_vendida : item.qtd_ofertada,
                price:      item.preco_unit,
                updated_at: new Date().toISOString()
              })
              .eq('id', item.id)
          );
          await Promise.all(productUpdates);
        }
      }

      console.log('✅ useTaskEditData: Dados atualizados com sucesso');
      toast.success('Dados atualizados com sucesso');
      return true;

    } catch (err: any) {
      console.error('🔍 useTaskEditData: Erro ao atualizar dados:', {
        error: err.message,
        taskId,
        stack: err.stack
      });
      setError(err.message);
      toast.error('Erro ao atualizar dados');
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (taskId && user?.id) {
      setData(null);
      setError(null);
      fetchTaskData();
    }
  }, [taskId, user?.id]);

  return {
    data,
    loading,
    error,
    refetch: fetchTaskData,
    updateTaskData
  };
};
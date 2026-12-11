import { applyOpportunityValues, fetchOpportunityValues } from '@/lib/opportunityTaskValues';
import { opportunitySalesType } from '@/lib/salesStatus';
import { logTaskSaveError, TaskSaveStageError, type TaskSaveStage } from '@/lib/taskSaveErrors';
import { currentActiveFilialId } from '@/lib/activeFilial';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { uploadPendingPhotos, TASK_PHOTOS_BUCKET, PRODUCT_PHOTOS_BUCKET } from '@/lib/mediaStorage';
import { useAuth } from '@/hooks/useAuth';
import { useOffline } from '@/hooks/useOffline';
import { Task, ProductType, Reminder } from '@/types/task';
import { toast } from '@/components/ui/use-toast';
import { mapSupabaseTaskToTask } from '@/lib/taskMapper';
import { loadFiliaisCache, createTaskWithFilialSnapshot, getFiliaisCacheList } from '@/lib/taskStandardization';
import { useActiveFilialFilter } from '@/hooks/useActiveFilialFilter';
import { filterOfflineTasksByFilial } from '@/lib/offlineFilialScope';
import { getSalesValueAsNumber, canPerformNumericOperation } from '@/lib/securityUtils';
import { fetchTaskMedia } from '@/lib/taskMedia';
import { insertTaskIdempotent } from '@/lib/taskSubmission';

// Query Keys para cache
export const QUERY_KEYS = {
  tasks: ['tasks'] as const,
  consultants: ['consultants'] as const,
  filiais: ['filiais'] as const,
  taskDetails: (id: string) => ['task', id] as const,
};

// Hook principal otimizado para carregar tasks com cache
export const useTasksOptimized = (includeDetails = false) => {
  const { user } = useAuth();
  const { isOnline, getOfflineTasks, saveTaskOffline } = useOffline();
  const queryClient = useQueryClient();
  // M3 — Filial Ativa: única autoridade de escopo desta listagem.
  const { filialId: activeScopeFilialId, isScopeReady } = useActiveFilialFilter();
  const tasksQueryKey = includeDetails
    ? ([...QUERY_KEYS.tasks, activeScopeFilialId, 'with-details'] as const)
    : ([...QUERY_KEYS.tasks, activeScopeFilialId] as const);

  // Função para verificar e criar perfil se necessário
  const ensureUserProfile = async () => {
    if (!user) return false;

    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('id, approval_status')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error && !error.message.includes('No rows')) {
        console.error('❌ Erro ao verificar perfil:', error);
        return false;
      }

      if (!profile) {
        console.log('🔄 Criando perfil ausente...');
        // Buscar filial padrão
        const { data: defaultFilial } = await supabase
          .from('filiais')
          .select('id')
          .order('nome')
          .limit(1)
          .single();

        // Use secure profile creation function
        const { error: createError } = await supabase.rpc('create_secure_profile', {
          user_id_param: user.id,
          name_param: user.user_metadata?.name || user.email?.split('@')[0] || 'Usuário',
          email_param: user.email || '',
          role_param: 'consultant',
          filial_id_param: defaultFilial?.id || null
        });

        if (createError) {
          console.error('❌ Erro ao criar perfil:', createError);
          return false;
        }
        
        console.log('✅ Perfil criado automaticamente (aguardando aprovação)');
        return false; // Return false since profile needs approval
      }

      return profile.approval_status === 'approved';
    } catch (error) {
      console.error('❌ Erro crítico na verificação do perfil:', error);
      return false;
    }
  };

  // Query com retry automático e fallback
  const tasksQuery = useQuery({
    queryKey: tasksQueryKey,
    queryFn: async () => {
      if (!user) throw new Error('User not authenticated');

      // Verificar perfil primeiro (sem criar se não existir para evitar loops)
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, approval_status')
          .eq('user_id', user.id)
          .maybeSingle();

        if (!profile || profile.approval_status !== 'approved') {
          console.log('❌ Perfil não encontrado ou não aprovado, retornando array vazio');
          return [];
        }
      } catch (error) {
        console.error('❌ Erro ao verificar perfil:', error);
        return [];
      }

        // Timeout de 15 segundos
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);

        try {
          // Carregar cache de filiais
          await loadFiliaisCache().catch(() => console.log('⚠️ Cache de filiais não carregado'));

          if (!isOnline) {
            console.log('📴 App offline - usando dados locais');
            return filterOfflineTasksByFilial(
              getOfflineTasks(),
              activeScopeFilialId,
              getFiliaisCacheList(),
            );
          }

          console.log('🔄 Carregando tasks via função segura (paginado)...');
          const TASKS_PAGE_LIMIT = 100;
          let tasksData, error;
          try {
            const result = await supabase
              .rpc('get_secure_tasks_paginated', {
                p_limit: TASKS_PAGE_LIMIT,
                p_offset: 0,
                p_filial_id: activeScopeFilialId,
              })
              .abortSignal(controller.signal);
            tasksData = result.data;
            error = result.error;
            console.log('✅ Tasks carregadas via função segura:', tasksData?.length || 0);
            console.log('🔍 DEBUG - Primeiras 3 tasks:', tasksData?.slice(0, 3).map((t: any) => ({
              id: t.id?.slice(0, 8),
              client: t.client,
              filial: t.filial,
              access_level: t.access_level
            })));
          } catch (rpcError: any) {
            console.log('⚠️ Função segura falhou, bloqueando acesso direto por segurança');
            
            // Log unauthorized access attempt
            try {
              await supabase.rpc('monitor_unauthorized_customer_access');
            } catch (logError) {
              console.error('Failed to log unauthorized access:', logError);
            }
            
            // Do NOT fall back to direct table access for security
            throw new Error('Access to customer data requires secure function. Direct table access blocked for security.');
          }

          clearTimeout(timeout);
          
          if (error) {
            console.error('❌ Erro ao carregar dados:', error);
            throw error;
          }

          if (!tasksData?.length) return [];

          // Se incluir detalhes, carregar products e reminders
          if (includeDetails) {
            const taskIds = tasksData.map(task => task.id);
            
            const [productsResult, remindersResult] = await Promise.all([
              supabase
                .from('products')
                .select('id, task_id, name, category, selected, quantity, price, observations')
                .in('task_id', taskIds),
              supabase
                .from('reminders')
                .select('id, task_id, title, description, date, time, completed')
                .in('task_id', taskIds)
            ]);

            const productsByTask = productsResult.data?.reduce((acc, product) => {
              if (!acc[product.task_id]) acc[product.task_id] = [];
              acc[product.task_id].push(product);
              return acc;
            }, {} as Record<string, any[]>) || {};

            const remindersByTask = remindersResult.data?.reduce((acc, reminder) => {
              if (!acc[reminder.task_id]) acc[reminder.task_id] = [];
              acc[reminder.task_id].push(reminder);
              return acc;
            }, {} as Record<string, any[]>) || {};

            // Mapear tasks com dados completos
            const mappedTasks = tasksData.map(task => {
              return mapSupabaseTaskToTask({
                ...task,
                products: productsByTask[task.id] || [],
                reminders: remindersByTask[task.id] || []
              });
            });
            
            return mappedTasks;
          }

          // Mapear tasks diretamente para máxima performance (sem details)
          const mappedTasks = tasksData.map(task => {
            return mapSupabaseTaskToTask({
              ...task,
              products: [], // Carregaremos sob demanda se necessário
              reminders: [] // Carregaremos sob demanda se necessário
            });
          });
          
          return mappedTasks;
      } catch (error) {
        clearTimeout(timeout);
        console.error('❌ Erro crítico ao carregar tasks:', error);
        
        // Melhor tratamento de erro - tentar cache local primeiro
        console.log('🔄 Tentando recuperar dados do cache local...');
        const cachedData = queryClient.getQueryData(tasksQueryKey);
        if (cachedData) {
          console.log('✅ Dados recuperados do cache local');
          return cachedData as Task[];
        }
        
        // Se offline, tentar dados offline
        if (!isOnline) {
          console.log('📴 Recuperando dados offline');
          return filterOfflineTasksByFilial(
            getOfflineTasks(),
            activeScopeFilialId,
            getFiliaisCacheList(),
          );
        }
        
        // Circuit breaker melhorado - só retornar vazio em último caso
        console.log('⚠️ Circuit breaker ativado - sem dados disponíveis');
        throw error; // Permitir que React Query tente novamente
      }
    },
    // Não-global nunca consulta antes da Filial Ativa estar resolvida.
    enabled: !!user && isScopeReady,
    staleTime: 3 * 60 * 1000, // 3 minutos - OTIMIZAÇÃO: reduzir Disk IO
    refetchOnWindowFocus: false, // OTIMIZAÇÃO: desabilitado para reduzir queries
    refetchOnMount: false, // OTIMIZAÇÃO: usar cache existente
    // RPC temporariamente incompatível: uma falha deve gerar uma única chamada controlada.
    retry: false,
    refetchInterval: false,
    meta: {
      errorMessage: 'Erro ao carregar tarefas'
    }
  });

  // Mutation para criar task
  const createTaskMutation = useMutation({
    mutationFn: async (taskData: Partial<Task>) => {
      if (!user) throw new Error('User not authenticated');

      // Identificador único da operação de criação (gerado no formulário).
      const submissionId: string | undefined = (taskData as any).submissionId;
      // Etapa atual e tarefa já gravada: usados no registro de falhas
      const ctx: { stage: TaskSaveStage; taskId: string | null } = { stage: 'preparacao', taskId: null };
      try {

      const standardizedTaskData = await createTaskWithFilialSnapshot(taskData);

      // ✅ Suporte a criação OFFLINE
      if (!isOnline) {
        const startDate = standardizedTaskData.startDate ? new Date(standardizedTaskData.startDate) : new Date();
        const endDate = standardizedTaskData.endDate ? new Date(standardizedTaskData.endDate) : startDate;

        const offlineTask: Task = {
          id:
            globalThis.crypto?.randomUUID?.() ||
            `offline_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          name: taskData.name || getDefaultTaskName(taskData.taskType || 'prospection'),
          responsible: taskData.responsible || user.email || '',
          client: taskData.client || '',
          clientCode: taskData.clientCode || '',
          property: standardizedTaskData.property || '',
          cpf: taskData.cpf,
          email: taskData.email,
          phone: taskData.phone,
          filial: standardizedTaskData.filial || '',
          // Campo ADITIVO (D1): UUID da Filial Ativa no momento da criação offline.
          // Não altera o payload enviado ao banco na sincronização.
          filialId: activeScopeFilialId || (standardizedTaskData as any).filial_id || null,
          filialAtendida: taskData.filialAtendida,
          taskType: (standardizedTaskData.taskType as any) || 'prospection',
          checklist: taskData.checklist || [],
          startDate,
          endDate,
          startTime: standardizedTaskData.startTime || '09:00',
          endTime: standardizedTaskData.endTime || '17:00',
          observations: standardizedTaskData.observations || '',
          priority: (standardizedTaskData.priority as any) || 'medium',
          reminders: taskData.reminders || [],
          photos: standardizedTaskData.photos || [],
          documents: standardizedTaskData.documents || [],
          checkInLocation: standardizedTaskData.checkInLocation,
          initialKm: standardizedTaskData.initialKm || 0,
          finalKm: standardizedTaskData.finalKm || 0,
          status: 'pending',
          createdBy: user.id,
          createdAt: new Date(),
          updatedAt: new Date(),
          isProspect: standardizedTaskData.isProspect || false,
          prospectNotes: standardizedTaskData.prospectNotes,
          prospectNotesJustification: standardizedTaskData.prospectNotesJustification,
          prospectItems: standardizedTaskData.prospectItems,
          salesValue: standardizedTaskData.salesValue,
          salesConfirmed: standardizedTaskData.salesConfirmed,
          salesType: taskData.salesType,
          partialSalesValue: taskData.partialSalesValue,
          familyProduct: taskData.familyProduct,
          equipmentQuantity: taskData.equipmentQuantity,
          propertyHectares: taskData.propertyHectares,
          equipmentList: taskData.equipmentList,
          // Mesmo submission_id será usado na sincronização online.
          submissionId,
          racOpportunityIds: taskData.racOpportunityIds,
          offline: true,
        } as any;

        saveTaskOffline(offlineTask);
        return offlineTask;
      }
      
      // Process equipment data from equipmentList
      const equipmentData = Array.isArray(taskData.equipmentList) && taskData.equipmentList.length > 0 
        ? {
            family_product: taskData.equipmentList[0]?.familyProduct || null,
            equipment_quantity: taskData.equipmentList.reduce((sum: number, eq: any) => sum + (eq.quantity || 0), 0),
            equipment_list: taskData.equipmentList
          }
        : {
            family_product: taskData.familyProduct || null,
            equipment_quantity: taskData.equipmentQuantity || 0,
            equipment_list: []
          };

      // Criar task no Supabase (idempotente via submission_id)
      ctx.stage = 'tarefa';
      const { task, reused } = await insertTaskIdempotent(
        {
          name: taskData.name || getDefaultTaskName(taskData.taskType || 'prospection'),
          responsible: taskData.responsible || user.email || '',
          ...(taskData.contactName !== undefined && { contact_name: taskData.contactName }),
          ...(taskData.contactFunction !== undefined && { contact_function: taskData.contactFunction }),
          client: taskData.client || '',
          clientcode: taskData.clientCode || '',
          property: standardizedTaskData.property || '',
          email: taskData.email || '',
          propertyhectares: taskData.propertyHectares || 0,
          filial: standardizedTaskData.filial || '',
          filial_atendida: taskData.filialAtendida || null,
          task_type: standardizedTaskData.taskType || 'prospection',
          start_date: standardizedTaskData.startDate?.toISOString().split('T')[0],
          end_date: standardizedTaskData.endDate?.toISOString().split('T')[0],
          start_time: standardizedTaskData.startTime,
          end_time: standardizedTaskData.endTime,
          observations: standardizedTaskData.observations || '',
          priority: standardizedTaskData.priority,
          // Fotos são enviadas ao Storage logo após o insert (precisamos do task.id).
          // NUNCA gravar Base64 aqui.
          photos: [],
          documents: standardizedTaskData.documents || [],
          check_in_location: standardizedTaskData.checkInLocation,
          initial_km: standardizedTaskData.initialKm || 0,
          final_km: standardizedTaskData.finalKm || 0,
          created_by: user.id,
          is_prospect: standardizedTaskData.isProspect || false,
          prospect_notes: standardizedTaskData.prospectNotes || '',
          sales_value: standardizedTaskData.salesValue || 0,
          sales_confirmed: standardizedTaskData.salesConfirmed,
          sales_type: taskData.salesType || null,
          // Technical Visit (task_type='technical_visit') — only pass when present
          ...(taskData.technicalCategory !== undefined && { technical_category: taskData.technicalCategory }),
          ...(taskData.technicalFunnelStage !== undefined && { technical_funnel_stage: taskData.technicalFunnelStage }),
          ...(taskData.technicalVisitData !== undefined && { technical_visit_data: taskData.technicalVisitData }),
          ...(taskData.opportunityInterest !== undefined && { opportunity_interest: taskData.opportunityInterest }),
          ...(taskData.opportunityUrgency !== undefined && { opportunity_urgency: taskData.opportunityUrgency }),
          ...(taskData.opportunityImpact !== undefined && { opportunity_impact: taskData.opportunityImpact }),
          ...(taskData.opportunityClosing !== undefined && { opportunity_closing: taskData.opportunityClosing }),
          ...(taskData.salesEstimate !== undefined && { sales_estimate: taskData.salesEstimate }),
          ...(taskData.nextAction !== undefined && { next_action: taskData.nextAction }),
          ...(taskData.nextActionDate !== undefined && {
            next_action_date: typeof taskData.nextActionDate === 'string'
              ? taskData.nextActionDate
              : (taskData.nextActionDate as Date)?.toISOString().split('T')[0],
          }),
          ...((taskData as any).checklistMachine !== undefined && {
            checklist_machine: (taskData as any).checklistMachine,
          }),
          ...equipmentData
        },
        submissionId,
      );

      console.log(reused ? '♻️ Continuando tarefa existente:' : '✅ Task criada com sucesso:', task.id);
      ctx.taskId = task.id;
      ctx.stage = 'fotos';

      // ---- Upload das fotos da tarefa para o Storage (path {task_id}/{arquivo}) ----
      const pendingTaskPhotos = (standardizedTaskData.photos || []).filter(Boolean);
      if (pendingTaskPhotos.length > 0) {
        const { photos: storedPhotos, failed } = await uploadPendingPhotos(
          TASK_PHOTOS_BUCKET,
          task.id,
          pendingTaskPhotos,
        );
        const onlyPaths = storedPhotos.filter(v => !v.startsWith('data:'));
        if (onlyPaths.length > 0) {
          const { error: photoUpdateError } = await supabase
            .from('tasks')
            .update({ photos: onlyPaths })
            .eq('id', task.id);
          if (photoUpdateError) {
            console.error('❌ Erro ao vincular fotos à tarefa:', photoUpdateError);
            void logTaskSaveError({ stage: 'fotos', error: photoUpdateError, submissionId, taskId: task.id, taskType: taskData.taskType });
          }
        }
        if (failed > 0) {
          toast({
            title: '⚠️ Fotos',
            description: `${failed} foto(s) não puderam ser enviadas. Edite a tarefa e tente novamente.`,
            variant: 'destructive',
          });
        }
      }
      console.log('📦 Verificando produtos para salvar:', {
        hasChecklist: !!taskData.checklist,
        checklistLength: taskData.checklist?.length || 0,
        checklist: taskData.checklist
      });

      // Auto-criar opportunity se task tem valor de venda (nunca para checklist da oficina)
      if (
        standardizedTaskData.taskType !== 'checklist' &&
        standardizedTaskData.salesValue &&
        standardizedTaskData.salesValue > 0
      ) {
        try {
          // Importar dinamicamente para evitar circular dependency
          const { ensureOpportunityForTask } = await import('./useOpportunityManager');

          await ensureOpportunityForTask({
            taskId: task.id,
            clientName: taskData.client || '',
            filial: standardizedTaskData.filial || '',
            salesValue: standardizedTaskData.salesValue,
            salesType: opportunitySalesType(standardizedTaskData.salesConfirmed, taskData.salesType),
            partialSalesValue: taskData.partialSalesValue || 0,
            salesConfirmed: standardizedTaskData.salesConfirmed || false
          });
          
          console.log('✅ Opportunity criada automaticamente para task:', task.id);
        } catch (opportunityError) {
          console.error('❌ Erro ao criar opportunity automaticamente:', opportunityError);
          void logTaskSaveError({ stage: 'oportunidade', error: opportunityError, submissionId, taskId: task.id, taskType: taskData.taskType });
          // Não falhar a criação da task por causa disso
        }
      }

      ctx.stage = 'produtos';
      // Em retomada (mesmo submission_id), não duplicar filhos já persistidos.
      const alreadyHasChild = async (table: 'products' | 'reminders') => {
        if (!reused) return false;
        const { count } = await supabase
          .from(table)
          .select('id', { count: 'exact', head: true })
          .eq('task_id', task.id);
        return (count ?? 0) > 0;
      };

      // Categorias válidas permitidas pela constraint do banco
      const validCategories = ['tires', 'lubricants', 'oils', 'greases', 'batteries', 'other'];
      const normalizeCategory = (category?: string) =>
        validCategories.includes(category || '') ? (category as string) : 'other';

      // Sobe as fotos pendentes do item para o Storage (nunca Base64 no banco)
      const withStoredPhotos = async (product: any) => {
        if (!product.photos?.length) return product;
        const { photos } = await uploadPendingPhotos(
          PRODUCT_PHOTOS_BUCKET,
          task.id,
          product.photos,
          { prefix: 'item' },
        );
        return { ...product, photos: photos.filter((v: string) => !v.startsWith('data:')) };
      };

      const toProductRow = (product: any) => ({
        task_id: task.id,
        name: product.name,
        category: normalizeCategory(product.category),
        selected: product.selected ?? false,
        quantity: product.quantity || 0,
        price: product.price || 0,
        observations: product.observations || '',
        photos: product.photos || [],
        response_status: (product as any).responseStatus ?? null,
        response_notes: (product as any).responseNotes ?? '',
      });

      const isWorkshopChecklist = standardizedTaskData.taskType === 'checklist';

      if (isWorkshopChecklist) {
        // ---- Checklist da Oficina: os itens canônicos SEMPRE existem no banco ----
        const norm = (v: string) => (v || '').trim().toLowerCase();
        const incoming: any[] = taskData.checklist || [];

        const { data: existing, error: existingError } = await supabase
          .from('products')
          .select('id, name, response_status, response_notes, photos')
          .eq('task_id', task.id);

        if (existingError) {
          throw new Error(`Falha ao consultar itens do checklist: ${existingError.message}`);
        }

        const existingByName = new Map((existing || []).map(p => [norm(p.name), p]));

        for (const item of incoming) {
          const current = existingByName.get(norm(item.name));
          const prepared = await withStoredPhotos(item);
          const row = toProductRow(prepared);

          if (!current) {
            const { error: insertError } = await supabase.from('products').insert(row);
            if (insertError) {
              throw new Error(`Falha ao salvar item "${item.name}": ${insertError.message}`);
            }
          } else {
            // Retomada: completa/atualiza o item existente sem duplicar
            const { error: updateError } = await supabase
              .from('products')
              .update({
                category: row.category,
                selected: row.selected,
                quantity: row.quantity,
                price: row.price,
                observations: row.observations,
                photos: row.photos?.length ? row.photos : (current as any).photos || [],
                response_status: row.response_status ?? (current as any).response_status ?? null,
                response_notes: row.response_notes || (current as any).response_notes || '',
              })
              .eq('id', (current as any).id);
            if (updateError) {
              throw new Error(`Falha ao atualizar item "${item.name}": ${updateError.message}`);
            }
          }
        }

        // ---- Validação pós-gravação: os itens canônicos devem estar completos ----
        const { data: saved, error: savedError } = await supabase
          .from('products')
          .select('id, name, response_status, response_notes, photos')
          .eq('task_id', task.id);

        if (savedError) {
          throw new Error(`Falha ao validar itens do checklist: ${savedError.message}`);
        }

        const savedNames = new Set((saved || []).map(p => norm(p.name)));
        const missing = incoming.filter(item => !savedNames.has(norm(item.name)));

        if (missing.length > 0 || (saved || []).length < incoming.length) {
          throw new Error(
            `Gravação parcial do checklist: ${(saved || []).length}/${incoming.length} itens salvos. Clique em Salvar novamente para continuar a mesma tarefa.`,
          );
        }

        console.log('✅ Checklist da Oficina validado:', (saved || []).length, 'itens no banco');
      } else if (taskData.checklist?.length && !(await alreadyHasChild('products'))) {
        console.log('🔄 Preparando para salvar produtos:', taskData.checklist.length);

        const checklistWithStoredPhotos = await Promise.all(
          taskData.checklist.map(withStoredPhotos),
        );
        const products = checklistWithStoredPhotos.map(toProductRow);

        console.log('📤 Enviando produtos para Supabase:', products.length);
        const { data: insertedProducts, error: productsError } = await supabase
          .from('products')
          .insert(products)
          .select();

        if (productsError) {
          console.error('❌ Erro ao salvar produtos:', productsError);
          throw new Error(`Falha ao salvar produtos: ${productsError.message}`);
        }
        console.log('✅ Produtos salvos com sucesso:', insertedProducts?.length || products.length);
      } else {
        console.log('⚠️ Nenhum produto na checklist para salvar');
      }


      ctx.stage = 'lembretes';
      if (taskData.reminders?.length && !(await alreadyHasChild('reminders'))) {
        const reminders = taskData.reminders.map(reminder => ({
          task_id: task.id,
          title: reminder.title,
          description: reminder.description || '',
          date: reminder.date.toISOString().split('T')[0],
          time: reminder.time,
          completed: reminder.completed || false
        }));
        
        const { error: remindersError } = await supabase.from('reminders').insert(reminders);
        if (remindersError) {
          console.error('❌ Erro ao salvar lembretes:', remindersError);
          throw new Error(`Falha ao salvar lembretes: ${remindersError.message}`);
        }
      }

      return task;
      } catch (err: any) {
        void logTaskSaveError({ stage: ctx.stage, error: err, submissionId, taskId: ctx.taskId, taskType: taskData.taskType });
        throw new TaskSaveStageError(ctx.stage, err, ctx.taskId);
      }
    },
    onSuccess: () => {
      // Invalidar cache para refetch otimizado
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tasks });
      toast({
        title: "✅ Tarefa Criada",
        description: "Tarefa salva com sucesso!",
      });
    },
    onError: (error: any) => {
      // Mensagem detalhada (tarefa gravada x pendente) é exibida pelo formulário.
      console.error('❌ Error creating task:', error);
    }
  });

  // Mutation para atualizar task
  const updateTaskMutation = useMutation({
    mutationFn: async ({ taskId, updates }: { taskId: string; updates: Partial<Task> }) => {
      let finalUpdates = { ...updates };
      
      if (updates.salesConfirmed === true || updates.salesConfirmed === false) {
        finalUpdates.status = 'completed';
      }

      if (updates.salesConfirmed !== undefined || (updates.salesValue && getSalesValueAsNumber(updates.salesValue) > 0)) {
        finalUpdates.isProspect = true;
      }

      // Fotos novas (Base64 em memória) vão para o Storage antes do update.
      if (Array.isArray(finalUpdates.photos) && finalUpdates.photos.length > 0) {
        const { photos, failed } = await uploadPendingPhotos(
          TASK_PHOTOS_BUCKET,
          taskId,
          finalUpdates.photos,
        );
        if (failed > 0) {
          throw new Error('Falha ao enviar uma ou mais fotos. Nenhuma alteração de foto foi perdida — tente novamente.');
        }
        finalUpdates.photos = photos;
      }

      const { error } = await supabase
        .from('tasks')
        .update({
          ...finalUpdates,
          updated_at: new Date().toISOString(),
          family_product: finalUpdates.familyProduct || null,
          equipment_quantity: finalUpdates.equipmentQuantity || null,
          equipment_list: finalUpdates.equipmentList || null
        })
        .eq('id', taskId);

      if (error) throw error;
      return finalUpdates;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tasks });
    },
    onError: (error: any) => {
      console.error('❌ Error updating task:', error);
      toast({
        title: "❌ Erro",
        description: "Erro ao atualizar tarefa.",
        variant: "destructive",
      });
    }
  });

  return {
    tasks: tasksQuery.data || [],
    loading: tasksQuery.isLoading,
    error: tasksQuery.error,
    createTask: createTaskMutation.mutateAsync,
    updateTask: (taskId: string, updates: Partial<Task>) => 
      updateTaskMutation.mutateAsync({ taskId, updates }),
    refetch: tasksQuery.refetch,
    isCreating: createTaskMutation.isPending,
    isUpdating: updateTaskMutation.isPending,
    // Função de força refresh melhorada
    forceRefresh: async () => {
      console.log('🔄 Executando force refresh completo...');
      // Limpar todo o cache
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tasks });
      queryClient.removeQueries({ queryKey: QUERY_KEYS.tasks });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.consultants });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.filiais });
      
      // Forçar refetch
      const result = await tasksQuery.refetch();
      console.log('✅ Force refresh concluído');
      return result;
    },
    // Função para resetar filtros e cache
    resetAndRefresh: async () => {
      console.log('🔄 Reset completo com filtros...');
      // Invalidação seletiva — não nukar todo o cache (evita cascade de refetch)
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tasks });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.consultants });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.filiais });
      const result = await tasksQuery.refetch();
      console.log('✅ Reset completo concluído');
      return result;
    }
  };
};

// Hook para carregar consultants com cache
export const useConsultants = () => {
  return useQuery({
    queryKey: QUERY_KEYS.consultants,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name')
        .eq('approval_status', 'approved')
        .order('name');
      
      if (error) throw error;
      return data || [];
    },
    staleTime: 10 * 60 * 1000, // 10 minutos - dados relativamente estáticos
    refetchOnWindowFocus: false,
  });
};

// Hook para carregar filiais com cache
export const useFiliais = () => {
  return useQuery({
    queryKey: QUERY_KEYS.filiais,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('filiais')
        .select('id, nome')
        .order('nome');
      
      if (error) throw error;
      return data || [];
    },
    staleTime: 10 * 60 * 1000, // 10 minutos - dados relativamente estáticos
    refetchOnWindowFocus: false,
  });
};

// Hook para carregar detalhes completos de uma task específica.
// Usa get_secure_task_by_id (1 linha) em vez de get_secure_tasks_with_customer_protection (500 linhas) para reduzir Disk I/O.
//
// PERFORMANCE (modal "Ver Relatório"):
//  - `includeMedia: false`  -> NÃO chama get_secure_task_media (mídia lazy via useTaskMedia)
//  - `includeProductPhotos: false` -> NÃO seleciona products.photos (coluna pesada/TOAST)
// PDF e checklist continuam usando os defaults (true), garantindo documento completo.
interface UseTaskDetailsOptions {
  includeMedia?: boolean;
  includeProductPhotos?: boolean;
}

const PRODUCT_COLUMNS_BASE =
  'id, task_id, name, category, selected, quantity, price, observations, response_status, response_notes';

export const useTaskDetails = (taskId: string | null, options: UseTaskDetailsOptions = {}) => {
  const { includeMedia = true, includeProductPhotos = true } = options;
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: taskId
      ? ([...QUERY_KEYS.taskDetails(taskId), includeMedia ? 'media' : 'nomedia', includeProductPhotos ? 'pphotos' : 'nopphotos'] as const)
      : ['task-details-empty'],
    queryFn: async () => {
      if (!taskId) return null;

      // Mídia pesada: usa cache do React Query — se useTaskMedia já buscou,
      // não faz nova chamada. Chave compartilhada com useTaskMedia.
      const mediaPromise = includeMedia
        ? queryClient.fetchQuery({
            queryKey: ['task-media', taskId] as const,
            queryFn: () => fetchTaskMedia(taskId),
            staleTime: 5 * 60 * 1000,
          })
        : Promise.resolve(null);

      const productColumns = includeProductPhotos
        ? `${PRODUCT_COLUMNS_BASE}, photos`
        : PRODUCT_COLUMNS_BASE;

      const [taskResult, extrasResult, productsResult, remindersResult, media] = await Promise.all([
        supabase.rpc('get_secure_task_by_id', { p_task_id: taskId, p_filial_id: await currentActiveFilialId() }),
        // 12 campos leves ausentes na RPC (contato, próxima ação, visita técnica).
        // Consulta direta em `tasks` sob RLS normal — substitui o useTaskEditData na visualização.
        supabase
          .from('tasks')
          .select(
            'contact_name, contact_function, next_action, next_action_date, technical_category, technical_funnel_stage, opportunity_interest, opportunity_urgency, opportunity_impact, opportunity_closing, sales_estimate, prospect_notes_justification',
          )
          .eq('id', taskId)
          .maybeSingle(),
        supabase.from('products').select(productColumns).eq('task_id', taskId),
        supabase.from('reminders').select('id, task_id, title, description, date, time, completed').eq('task_id', taskId),
        mediaPromise,
      ]);
      const opportunityValues = await fetchOpportunityValues(taskId);

      if (taskResult.error) throw taskResult.error;

      const taskData = taskResult.data?.[0] ?? null;
      if (!taskData) return null;

      const taskWithProducts = {
        ...taskData,
        ...(extrasResult.data || {}),
        // Mídia pesada carregada sob demanda via get_secure_task_media
        ...(media
          ? {
              photos: media.photos,
              documents: media.documents,
              technical_visit_data: media.technicalVisitData,
            }
          : {}),
        products: productsResult.data || [],
        reminders: remindersResult.data || [],
      };
      return applyOpportunityValues(mapSupabaseTaskToTask(taskWithProducts), opportunityValues);
    },
    enabled: !!taskId,
    staleTime: 30 * 1000, // 30s — evita re-fetches ao reabrir o mesmo modal; invalidar via queryClient em mutations
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
};

// Função helper para nome padrão da tarefa
const getDefaultTaskName = (taskType: string): string => {
  switch (taskType) {
    case 'ligacao':
      return 'Ligação para Cliente';
    case 'checklist':
      return 'Checklist da Oficina';
    case 'technical_visit':
      return 'Visita Técnica';
    default:
      return 'Visita à Fazenda';
  }
};
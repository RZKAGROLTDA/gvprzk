import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CalendarDays, Users, RotateCcw, BarChart3, CalendarPlus, GraduationCap } from 'lucide-react';
import { WeeklyAgenda } from '@/components/crm/WeeklyAgenda';
import { ClientPortfolio } from '@/components/crm/ClientPortfolio';
import { Returns } from '@/components/crm/Returns';
import { CRMManagement } from '@/components/crm/CRMManagement';
import { VisitSchedulePanel } from '@/components/crm/VisitSchedulePanel';
import { TrainingsPanel } from '@/components/crm/TrainingsPanel';
import { useUserRole } from '@/hooks/useUserRole';
import { ReceivedHistory } from '@/components/crm/ReceivedHistory';
import { useReceivedHolders, useReceivedSources } from '@/hooks/useHistoryTransfer';
import { History } from 'lucide-react';

const CRM: React.FC = () => {
  const { isManager, isSupervisor } = useUserRole();
  const canManage = isManager || isSupervisor;
  const [searchParams, setSearchParams] = useSearchParams();

  // Deep-link de abas: /crm?tab=programacao | retornos | treinamentos | ...
  // A aba existe para quem recebeu histórico de outro vendedor e para o gestor que pode consultar esses vendedores.
  const ownReceived = (useReceivedSources().data?.length ?? 0) > 0;
  const hasReceived = ownReceived || (useReceivedHolders(canManage).data?.length ?? 0) > 0;
  const VALID_TABS = React.useMemo(
    () => ['agenda', 'programacao', 'carteira', 'retornos', 'treinamentos', ...(hasReceived ? ['historico'] : []), ...(canManage ? ['gerencial'] : [])],
    [canManage, hasReceived],
  );
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab && VALID_TABS.includes(requestedTab) ? requestedTab : 'agenda';

  const handleTabChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { replace: true });
  };


  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-lg">CRM do Vendedor</CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0 sm:p-4 sm:pt-0">
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
            <TabsList className="flex h-auto w-full justify-start overflow-x-auto">
              <TabsTrigger value="agenda" className="gap-2">
                <CalendarDays className="h-4 w-4" /> Agenda Semanal
              </TabsTrigger>
              <TabsTrigger value="programacao" className="gap-2">
                <CalendarPlus className="h-4 w-4" /> Programação
              </TabsTrigger>
              <TabsTrigger value="carteira" className="gap-2">
                <Users className="h-4 w-4" /> Carteira
              </TabsTrigger>
              <TabsTrigger value="retornos" className="gap-2">
                <RotateCcw className="h-4 w-4" /> Retornos
              </TabsTrigger>
              <TabsTrigger value="treinamentos" className="gap-2">
                <GraduationCap className="h-4 w-4" /> Treinamentos
              </TabsTrigger>
              {hasReceived && (
                <TabsTrigger value="historico" className="gap-2">
                  <History className="h-4 w-4" /> Histórico recebido
                </TabsTrigger>
              )}
              {canManage && (
                <TabsTrigger value="gerencial" className="gap-2">
                  <BarChart3 className="h-4 w-4" /> Gerencial
                </TabsTrigger>
              )}
            </TabsList>
            <TabsContent value="agenda" className="mt-3">
              <WeeklyAgenda />
            </TabsContent>
            <TabsContent value="programacao" className="mt-4">
              <VisitSchedulePanel />
            </TabsContent>
            <TabsContent value="carteira" className="mt-4">
              <ClientPortfolio />
            </TabsContent>
            <TabsContent value="retornos" className="mt-4">
              <Returns />
            </TabsContent>
            <TabsContent value="treinamentos" className="mt-4">
              <TrainingsPanel />
            </TabsContent>
            {hasReceived && (
              <TabsContent value="historico" className="mt-4">
                <ReceivedHistory />
              </TabsContent>
            )}
            {canManage && (
              <TabsContent value="gerencial" className="mt-4">
                <CRMManagement />
              </TabsContent>
            )}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default CRM;

export interface Task {
  id: string;
  name: string;
  responsible: string;
  client: string;
  clientCode?: string;
  property: string;
  cpf?: string;
  email?: string;
  phone?: string;
  function?: string;
  functionOther?: string;
  filial?: string;
  filialAtendida?: string; // Filial atendida durante a ligação (pode ser diferente da filial do usuário)
  racOpportunityIds?: string[]; // Local metadata, replayed through rac_register_activity, never a tasks column.
  taskType: 'prospection' | 'ligacao' | 'checklist' | 'technical_visit';
  checklist: ProductType[];
  startDate: Date;
  endDate: Date;
  startTime: string;
  endTime: string;
  observations: string;
  priority: 'low' | 'medium' | 'high';
  reminders: Reminder[];
  photos: string[];
  documents: string[];
  checkInLocation?: {
    lat: number;
    lng: number;
    timestamp: Date;
  };
  initialKm: number;
  finalKm: number;
  status: 'pending' | 'in_progress' | 'completed' | 'closed';
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  isProspect: boolean;
  prospectNotes?: string;
  prospectNotesJustification?: string; // For "Outros" option justification
  prospectItems?: ProductType[];
  salesValue?: number | string; // Allow string for masked values like ">10k"
  salesConfirmed?: boolean;
  salesType?: 'ganho' | 'parcial' | 'perdido' | 'prospect';
  partialSalesValue?: number; // Calculated partial sales value from database
  familyProduct?: string;
  equipmentQuantity?: number;
  propertyHectares?: number;
  equipmentList?: {id: string, familyProduct: string, quantity: number}[];
  // Technical Visit (task_type = 'technical_visit') — optional fields
  technicalCategory?: string;
  technicalFunnelStage?: string;
  technicalVisitData?: any;
  opportunityInterest?: 'baixa' | 'media' | 'alta';
  opportunityUrgency?: 'baixa' | 'media' | 'alta';
  opportunityImpact?: 'baixa' | 'media' | 'alta';
  opportunityClosing?: 'baixa' | 'media' | 'alta';
  salesEstimate?: { servicos?: number; pecas?: number; treinamento?: number };
  // Visita Técnica — contato atendido no cliente (separado do vendedor `responsible`)
  contactName?: string;
  contactFunction?: string;
  nextAction?: string;
  nextActionDate?: Date | string;
  // Workshop Checklist — snapshot da máquina específica auditada
  checklistMachine?: {
    equipment_id?: string;
    tipo?: string;
    modelo?: string;
    chassi_serie?: string;
    ano?: string;
    horimetro?: string;
    status?: string;
    observacao?: string;
  };
  // Se marcado, tentar adicionar a máquina em client_equipment ao salvar
  registerMachineInClient?: boolean;
  // Security metadata
  isMasked?: boolean; // Indicates if customer data is masked for security
}

export interface ProductType {
  id: string;
  name: string;
  category: 'tires' | 'lubricants' | 'oils' | 'greases' | 'batteries' | 'parts' | 'services' | 'other';
  selected: boolean;
  quantity?: number;
  price?: number;
  observations?: string;
  photos?: string[];
  // Workshop Checklist — status por item
  responseStatus?: 'conforme' | 'atencao' | 'nao_conforme' | 'na' | null;
  responseNotes?: string;
}

export interface Reminder {
  id: string;
  title: string;
  description: string;
  date: Date;
  time: string;
  completed: boolean;
}

export interface TaskStats {
  totalVisits: number;
  completedVisits: number;
  prospects: number;
  salesValue: number;
  conversionRate: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'manager' | 'rac' | 'cpa' | 'csa' | 'consultant';
  avatar?: string;
}
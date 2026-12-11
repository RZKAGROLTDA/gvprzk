import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Calculator, Package, TrendingUp, AlertCircle, Plus,
  ClipboardList, User as UserIcon, FileText, CheckCircle2, XCircle, MinusCircle, Target,
} from 'lucide-react';
import { Autocomplete, AutocompleteOption } from '@/components/ui/autocomplete';
import { predefinedProducts } from '@/lib/predefinedProducts';
import { SectionCard } from '@/components/task-form/sections/SectionCard';
import { cn } from '@/lib/utils';

interface OpportunityItem {
  id: string;
  produto: string;
  sku: string;
  qtd_ofertada: number;
  qtd_vendida: number;
  preco_unit: number;
  subtotal_ofertado: number;
  subtotal_vendido: number;
  incluir_na_venda_parcial?: boolean;
}

interface StandardTaskFormProps {
  formData: {
    customerName: string;
    customerEmail: string;
    filial: string;
    filialAtendida?: string;
    observacoes: string;
    status: string;
    prospectNotes: string;
    prospectNotesJustification?: string;
    products: OpportunityItem[];
    name: string;
    responsible: string;
    property: string;
    phone: string;
    clientCode: string;
    taskType: 'visita' | 'ligacao' | 'checklist';
    priority: 'low' | 'medium' | 'high';
    startDate: string;
    endDate: string;
    startTime: string;
    endTime: string;
    familyProduct: string;
    equipmentQuantity: number;
    propertyHectares: number;
    // Valor de fallback para casos sem items
    fallbackTotalValue?: number;
    partialSalesValue?: number;
  };
  filiais?: { id: string; nome: string }[];
  onFormDataChange: (data: any) => void;
  onSubmit: (data: any) => void;
  isSubmitting: boolean;
  showProductsSection?: boolean;
  title: string;
}

export const StandardTaskForm: React.FC<StandardTaskFormProps> = ({
  formData,
  onFormDataChange,
  onSubmit,
  isSubmitting,
  showProductsSection = true,
  title,
  filiais = []
}) => {
  // Converter produtos pré-definidos para opções do autocomplete
  const productOptions: AutocompleteOption[] = predefinedProducts.map(product => ({
    value: product.name,
    label: product.name,
    category: product.category
  }));
  // Cálculos dos totais (READ-ONLY)
  // Valor Total da Oportunidade deve ser FIXO baseado no subtotal_ofertado original
  // Se não houver produtos, usar o valor de fallback (para casos de versões desatualizadas)
  const valorTotalOportunidade = useMemo(() => {
    const valorDosProdutos = formData.products.reduce((sum, item) => {
      return sum + (item.subtotal_ofertado || 0);
    }, 0);
    
    // Se não há produtos mas há valor de fallback, usar o fallback
    if (valorDosProdutos === 0 && formData.fallbackTotalValue) {
      return formData.fallbackTotalValue;
    }
    
    return valorDosProdutos;
  }, [formData.products, formData.fallbackTotalValue]);

  const valorVendaParcial = useMemo(() => {
    // Sem produtos cadastrados: preservar o valor parcial já salvo na negociação.
    if (formData.products.length === 0) return Number(formData.partialSalesValue) || 0;
    return formData.products
      .filter(item => item.incluir_na_venda_parcial)
      .reduce((sum, item) => {
        // CORRETO: usar sempre qtd_vendida para calcular valor da venda parcial
        return sum + (item.qtd_vendida * item.preco_unit);
      }, 0);
  }, [formData.products, formData.partialSalesValue]);

  const valorVenda = useMemo(() => {
    switch (formData.status) {
      case 'venda_total':
        return valorTotalOportunidade;
      case 'venda_parcial':
        return valorVendaParcial;
      default:
        return 0;
    }
  }, [formData.status, valorTotalOportunidade, valorVendaParcial]);

  // Contador de itens incluídos
  const itensIncluidos = useMemo(() => {
    return formData.products.filter(item => item.incluir_na_venda_parcial).length;
  }, [formData.products]);

  const handleStatusChange = (newStatus: string) => {
    console.log('🚨 STATUS MUDOU NO RADIO BUTTON:', {
      from: formData.status,
      to: newStatus,
      valorVenda: newStatus === 'prospect' ? 0 : (newStatus === 'venda_total' ? valorTotalOportunidade : valorVendaParcial),
      timestamp: new Date().toISOString()
    });
    
    onFormDataChange({
      ...formData,
      status: newStatus,
      ...(newStatus !== 'venda_perdida' && { prospectNotes: '' })
    });
  };

  // Funções para gerenciar itens da oportunidade
  const handleItemToggle = (itemIndex: number) => {
    onFormDataChange({
      ...formData,
      products: formData.products.map((product, index) => 
        index === itemIndex 
          ? { 
              ...product, 
              incluir_na_venda_parcial: !product.incluir_na_venda_parcial,
              qtd_vendida: !product.incluir_na_venda_parcial ? product.qtd_vendida || product.qtd_ofertada : 0
            }
          : product
      )
    });
  };

  // Função para atualizar quantidade do produto
  const handleQuantityChange = (itemIndex: number, newQuantity: number) => {
    onFormDataChange({
      ...formData,
      products: formData.products.map((product, index) => 
        index === itemIndex 
          ? { 
              ...product, 
              qtd_ofertada: newQuantity,
              qtd_vendida: product.incluir_na_venda_parcial ? newQuantity : product.qtd_vendida,
              subtotal_ofertado: newQuantity * product.preco_unit // CORRETO: recalcular subtotal
            }
          : product
      )
    });
  };

  // Função para atualizar quantidade vendida diretamente
  const handleSoldQuantityChange = (itemIndex: number, newQuantity: number) => {
    onFormDataChange({
      ...formData,
      products: formData.products.map((product, index) => 
        index === itemIndex 
          ? { 
              ...product, 
              qtd_vendida: newQuantity,
              subtotal_vendido: newQuantity * product.preco_unit // CORRETO: recalcular subtotal vendido
            }
          : product
      )
    });
  };

  const handleSelectAll = () => {
    onFormDataChange({
      ...formData,
      products: formData.products.map(product => ({
        ...product,
        incluir_na_venda_parcial: true
      }))
    });
  };

  const handleClearSelection = () => {
    onFormDataChange({
      ...formData,
      products: formData.products.map(product => ({
        ...product,
        incluir_na_venda_parcial: false
      }))
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Incluir os valores calculados no formData antes de salvar
    // CORREÇÃO: Preservar o status selecionado pelo usuário, não forçar 'closed'
    const formDataWithValues = {
      ...formData,
      salesValue: valorVenda, // Valor da venda calculado
      prospectValue: valorTotalOportunidade, // Valor total da oportunidade (fixo)
      partialSalesValue: valorVendaParcial, // Valor da venda parcial
      // Status deve permanecer o que foi selecionado pelo usuário (venda_parcial, venda_total, etc.)
    };
    
    onSubmit(formDataWithValues);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Informações da Tarefa */}
      <SectionCard
        icon={ClipboardList}
        title="Informações da Tarefa"
        description="Dados gerais, tipo e agendamento"
        tone="primary"
        contentClassName="space-y-4"
      >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="taskName">Nome da Tarefa</Label>
              <Input
                id="taskName"
                value={formData.name}
                onChange={(e) => onFormDataChange({ ...formData, name: e.target.value })}
                placeholder="Nome da tarefa"
                required
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="responsible">Responsável</Label>
              <Input
                id="responsible"
                value={formData.responsible}
                onChange={(e) => onFormDataChange({ ...formData, responsible: e.target.value })}
                placeholder="Responsável pela tarefa"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="taskType">Tipo de Atividade</Label>
              <Select 
                value={formData.taskType} 
                onValueChange={(value: 'visita' | 'ligacao' | 'checklist') => 
                  onFormDataChange({ ...formData, taskType: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="visita">Visita</SelectItem>
                  <SelectItem value="ligacao">Ligação</SelectItem>
                  <SelectItem value="checklist">Checklist</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="priority">Prioridade</Label>
              <Select 
                value={formData.priority} 
                onValueChange={(value: 'low' | 'medium' | 'high') => 
                  onFormDataChange({ ...formData, priority: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Baixa</SelectItem>
                  <SelectItem value="medium">Média</SelectItem>
                  <SelectItem value="high">Alta</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="startDate">Data de Início</Label>
              <Input
                id="startDate"
                type="date"
                value={formData.startDate}
                onChange={(e) => onFormDataChange({ ...formData, startDate: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="endDate">Data de Fim</Label>
              <Input
                id="endDate"
                type="date"
                value={formData.endDate}
                onChange={(e) => onFormDataChange({ ...formData, endDate: e.target.value })}
                required
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="startTime">Hora de Início</Label>
              <Input
                id="startTime"
                type="time"
                value={formData.startTime}
                onChange={(e) => onFormDataChange({ ...formData, startTime: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="endTime">Hora de Fim</Label>
              <Input
                id="endTime"
                type="time"
                value={formData.endTime}
                onChange={(e) => onFormDataChange({ ...formData, endTime: e.target.value })}
                required
              />
            </div>
          </div>
      </SectionCard>

      {/* Informações do Cliente */}
      <SectionCard
        icon={UserIcon}
        title="Informações do Cliente"
        description="Dados de contato e localização"
        tone="primary"
        contentClassName="space-y-4"
      >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="customerName">Nome do Cliente</Label>
              <Input
                id="customerName"
                value={formData.customerName}
                onChange={(e) => onFormDataChange({ ...formData, customerName: e.target.value })}
                placeholder="Nome do cliente"
                required
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="customerEmail">Email</Label>
              <Input
                id="customerEmail"
                type="email"
                value={formData.customerEmail || ''}
                onChange={(e) => onFormDataChange({ ...formData, customerEmail: e.target.value })}
                placeholder="Email do cliente"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => onFormDataChange({ ...formData, phone: e.target.value })}
                placeholder="Telefone do cliente"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="clientCode">Código do Cliente</Label>
              <Input
                id="clientCode"
                value={formData.clientCode}
                onChange={(e) => onFormDataChange({ ...formData, clientCode: e.target.value })}
                placeholder="Código do cliente"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="property">Propriedade</Label>
              <Input
                id="property"
                value={formData.property}
                onChange={(e) => onFormDataChange({ ...formData, property: e.target.value })}
                placeholder="Nome da propriedade"
                required
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="filial">Filial</Label>
              <Input
                id="filial"
                value={formData.filial}
                onChange={(e) => onFormDataChange({ ...formData, filial: e.target.value })}
                placeholder="Filial"
                required
              />
            </div>
          </div>

          {/* Filial Atendida - apenas para ligações */}
          {formData.taskType === 'ligacao' && (
            <div className="space-y-2">
              <Label htmlFor="filialAtendida">Filial Atendida</Label>
              <Select 
                value={formData.filialAtendida || ''} 
                onValueChange={(value) => onFormDataChange({ ...formData, filialAtendida: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a filial atendida" />
                </SelectTrigger>
                <SelectContent>
                  {filiais.map((filial) => (
                    <SelectItem key={filial.id} value={filial.nome}>
                      {filial.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Selecione a filial que está sendo atendida nesta ligação
              </p>
            </div>
          )}

          {formData.taskType !== 'ligacao' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="equipmentQuantity">Quantidade de Equipamentos</Label>
                <Input
                  id="equipmentQuantity"
                  type="number"
                  min="0"
                  value={formData.equipmentQuantity}
                  onChange={(e) => onFormDataChange({ 
                    ...formData, 
                    equipmentQuantity: parseInt(e.target.value) || 0 
                  })}
                  placeholder="Quantidade"
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="propertyHectares">Hectares da Propriedade</Label>
                <Input
                  id="propertyHectares"
                  type="number"
                  min="0"
                  step="0.1"
                  value={formData.propertyHectares}
                  onChange={(e) => onFormDataChange({ 
                    ...formData, 
                    propertyHectares: parseFloat(e.target.value) || 0 
                  })}
                  placeholder="Hectares"
                />
              </div>
            </div>
          )}

          {formData.taskType === 'checklist' && (
            <div className="space-y-2">
              <Label htmlFor="familyProduct">Família do Produto</Label>
              <Input
                id="familyProduct"
                value={formData.familyProduct}
                onChange={(e) => onFormDataChange({ ...formData, familyProduct: e.target.value })}
                placeholder="Família do produto"
              />
            </div>
          )}
      </SectionCard>

      {/* Seção de Produtos e Valores - SEMPRE VISÍVEL */}
      {showProductsSection && (
        <SectionCard
          icon={Package}
          title="Produtos / Serviços e Valores"
          description="Itens ofertados, status e fechamento da oportunidade"
          tone="success"
          contentClassName="space-y-6"
        >
            {/* Resumo Financeiro - KPIs compactos */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total da Oportunidade</p>
                <p className="mt-1 text-2xl font-bold text-primary tabular-nums">
                  R$ {valorTotalOportunidade.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="rounded-lg border border-warning/20 bg-warning/5 p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Venda Parcial</p>
                <p className="mt-1 text-2xl font-bold text-warning tabular-nums">
                  R$ {valorVendaParcial.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {itensIncluidos} de {formData.products.length} itens
                  {formData.products.length === 0 && ' (sem produtos)'}
                </p>
              </div>
              <div className="rounded-lg border border-success/20 bg-success/5 p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {formData.status === 'venda_total' ? 'Venda Fechada'
                    : formData.status === 'venda_parcial' ? 'Venda Parcial'
                    : 'Valor da Venda'}
                </p>
                <p className="mt-1 text-2xl font-bold text-success tabular-nums">
                  R$ {valorVenda.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>

            {/* Status da Venda — cards visuais (mantém RadioGroup por baixo para a11y/lógica) */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Status da Oportunidade</Label>
              <RadioGroup
                value={formData.status}
                onValueChange={handleStatusChange}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                {[
                  { value: 'prospect',      label: 'Prospect',      desc: 'Em prospecção',                  icon: Target,         tone: 'primary'     as const },
                  { value: 'venda_total',   label: 'Venda Total',   desc: 'Todos os itens fechados',        icon: CheckCircle2,   tone: 'success'     as const },
                  { value: 'venda_parcial', label: 'Venda Parcial', desc: 'Itens selecionados fechados',    icon: MinusCircle,    tone: 'warning'     as const },
                  { value: 'venda_perdida', label: 'Venda Perdida', desc: 'Negócio não realizado',          icon: XCircle,        tone: 'destructive' as const },
                ].map(({ value, label, desc, icon: Icon, tone }) => {
                  const active = formData.status === value;
                  const ring   = tone === 'success' ? 'border-success bg-success/5'
                             : tone === 'warning' ? 'border-warning bg-warning/5'
                             : tone === 'destructive' ? 'border-destructive bg-destructive/5'
                             : 'border-primary bg-primary/5';
                  const iconC  = tone === 'success' ? 'text-success'
                             : tone === 'warning' ? 'text-warning'
                             : tone === 'destructive' ? 'text-destructive'
                             : 'text-primary';
                  return (
                    <Label
                      key={value}
                      htmlFor={value}
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                        active ? ring : 'border-border bg-background hover:border-muted-foreground/40',
                      )}
                    >
                      <RadioGroupItem value={value} id={value} className="mt-0.5" />
                      <Icon className={cn('h-5 w-5 shrink-0 mt-0.5', iconC)} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold leading-tight">{label}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{desc}</div>
                      </div>
                    </Label>
                  );
                })}
              </RadioGroup>
            </div>

            {/* Lista de Produtos com Seleção para Venda Parcial */}
            {formData.status === 'venda_parcial' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">
                    Selecione os itens para venda parcial:
                  </Label>
                  <div className="space-x-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleSelectAll}
                    >
                      Selecionar Todos
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleClearSelection}
                    >
                      Limpar Seleção
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  {formData.products.map((product, index) => (
                    <div
                      key={product.id}
                      className={`border rounded-lg p-4 transition-colors ${
                        product.incluir_na_venda_parcial 
                          ? 'border-primary bg-primary/5' 
                          : 'border-muted'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <Checkbox
                          id={`product-${index}`}
                          checked={product.incluir_na_venda_parcial}
                          onCheckedChange={() => handleItemToggle(index)}
                        />
                        
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div>
                            <Label className="text-sm font-medium">{product.produto}</Label>
                            <p className="text-xs text-muted-foreground">SKU: {product.sku}</p>
                          </div>
                          
                           <div>
                             <Label className="text-xs text-muted-foreground">Qtd: {product.qtd_vendida}</Label>
                             <Input
                               type="number"
                               min="0"
                               value={product.qtd_vendida}
                               onChange={(e) => handleSoldQuantityChange(index, parseInt(e.target.value) || 0)}
                               className="h-8 text-sm"
                               disabled={!product.incluir_na_venda_parcial}
                             />
                           </div>
                          
                          <div>
                            <p className="text-sm">
                              R$ {product.preco_unit.toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2
                              })}
                            </p>
                          </div>
                          
                           <div>
                             <p className="text-sm font-medium">
                               Total: R$ {(product.qtd_vendida * product.preco_unit).toLocaleString('pt-BR', {
                                 minimumFractionDigits: 2,
                                 maximumFractionDigits: 2
                               })}
                             </p>
                           </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Seção para adicionar produtos quando não há produtos */}
            {formData.products.length === 0 && (
              <div className="text-center p-8 border-2 border-dashed border-muted-foreground/25 rounded-lg">
                <Package className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium text-muted-foreground mb-2">
                  Nenhum produto cadastrado
                </h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Esta tarefa ainda não possui produtos ou serviços cadastrados.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    // Adiciona um produto vazio para começar
                    const newProduct = {
                      id: `new-${Date.now()}`,
                      produto: '',
                      sku: '',
                      qtd_ofertada: 1,
                      qtd_vendida: 0,
                      preco_unit: 0,
                      subtotal_ofertado: 0,
                      subtotal_vendido: 0,
                      incluir_na_venda_parcial: false
                    };
                    onFormDataChange({
                      ...formData,
                      products: [newProduct]
                    });
                  }}
                  className="gap-2"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar Primeiro Produto
                </Button>
              </div>
            )}

            {/* Lista Completa de Produtos (Somente Leitura) */}
            {formData.products.length > 0 && formData.status !== 'venda_parcial' && (
              <div className="space-y-4">
                <Label className="text-base font-semibold">Produtos Oferecidos:</Label>
                <div className="space-y-2">
                  {formData.products.map((product, index) => (
                    <div key={product.id} className="border rounded p-3 bg-muted/20 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm">Nome do Produto</Label>
                          <Autocomplete
                            options={productOptions}
                            value={product.produto}
                            onSelect={(selectedValue) => {
                              const updatedProducts = [...formData.products];
                              updatedProducts[index] = { ...product, produto: selectedValue };
                              onFormDataChange({
                                ...formData,
                                products: updatedProducts
                              });
                            }}
                            placeholder="Digite ou selecione um produto"
                            searchPlaceholder="Buscar produtos..."
                            emptyMessage="Nenhum produto encontrado. Digite para adicionar um novo."
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm">SKU/Código</Label>
                          <Input
                            value={product.sku}
                            onChange={(e) => {
                              const updatedProducts = [...formData.products];
                              updatedProducts[index] = { ...product, sku: e.target.value };
                              onFormDataChange({
                                ...formData,
                                products: updatedProducts
                              });
                            }}
                            placeholder="SKU ou código"
                          />
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm">Quantidade</Label>
                          <Input
                            type="number"
                            min="1"
                            value={product.qtd_ofertada}
                            onChange={(e) => {
                              const newQtd = parseInt(e.target.value) || 1;
                              const updatedProducts = [...formData.products];
                              updatedProducts[index] = { 
                                ...product, 
                                qtd_ofertada: newQtd,
                                subtotal_ofertado: newQtd * product.preco_unit
                              };
                              onFormDataChange({
                                ...formData,
                                products: updatedProducts
                              });
                            }}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm">Preço Unitário (R$)</Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={product.preco_unit}
                            onChange={(e) => {
                              const newPrice = parseFloat(e.target.value) || 0;
                              const updatedProducts = [...formData.products];
                              updatedProducts[index] = { 
                                ...product, 
                                preco_unit: newPrice,
                                subtotal_ofertado: product.qtd_ofertada * newPrice
                              };
                              onFormDataChange({
                                ...formData,
                                products: updatedProducts
                              });
                            }}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm">Subtotal</Label>
                          <div className="flex items-center h-10 px-3 py-2 border rounded-md bg-muted">
                            <span className="text-sm font-medium">
                              R$ {(product.qtd_ofertada * product.preco_unit).toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                      
                      {/* Botão para remover produto */}
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const updatedProducts = formData.products.filter((_, i) => i !== index);
                            onFormDataChange({
                              ...formData,
                              products: updatedProducts
                            });
                          }}
                          className="text-destructive hover:text-destructive"
                        >
                          Remover
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                
                {/* Botão para adicionar mais produtos */}
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const newProduct = {
                        id: `new-${Date.now()}`,
                        produto: '',
                        sku: '',
                        qtd_ofertada: 1,
                        qtd_vendida: 0,
                        preco_unit: 0,
                        subtotal_ofertado: 0,
                        subtotal_vendido: 0,
                        incluir_na_venda_parcial: false
                      };
                      onFormDataChange({
                        ...formData,
                        products: [...formData.products, newProduct]
                      });
                    }}
                    className="gap-2"
                  >
                    <Plus className="h-4 w-4" />
                    Adicionar Produto
                  </Button>
                </div>
              </div>
            )}

            {/* Motivo da Perda (obrigatório para venda perdida) */}
            {formData.status === 'venda_perdida' && (
              <div className="space-y-2">
                <Label htmlFor="prospectNotes" className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-destructive" />
                  Motivo da Perda (Obrigatório)
                </Label>
                <Select 
                  value={formData.prospectNotes || ''} 
                  onValueChange={(value) => onFormDataChange({ 
                    ...formData, 
                    prospectNotes: value,
                    ...(value !== 'Outros' && { prospectNotesJustification: '' })
                  })}
                >
                  <SelectTrigger className="z-10">
                    <SelectValue placeholder="Selecione o motivo da perda" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    <SelectItem value="Preço">Preço</SelectItem>
                    <SelectItem value="Falta de Produto">Falta de Produto</SelectItem>
                    <SelectItem value="Paralelo">Paralelo</SelectItem>
                    <SelectItem value="Duplo Domicilio">Duplo Domicilio</SelectItem>
                    <SelectItem value="Outros">Outros</SelectItem>
                  </SelectContent>
                </Select>
                
                {/* Campo de justificativa para "Outros" */}
                {formData.prospectNotes === 'Outros' && (
                  <div className="space-y-2">
                    <Label htmlFor="prospectNotesJustification">Justificativa (Obrigatório)</Label>
                    <Textarea
                      id="prospectNotesJustification"
                      value={formData.prospectNotesJustification || ''}
                      onChange={(e) => onFormDataChange({ 
                        ...formData, 
                        prospectNotesJustification: e.target.value 
                      })}
                      placeholder="Descreva o motivo da perda..."
                      required
                      className="min-h-[80px]"
                    />
                  </div>
                )}
              </div>
            )}
        </SectionCard>
      )}

      {/* Observações */}
      <SectionCard
        icon={FileText}
        title="Observações"
        description="Notas e considerações adicionais"
        tone="muted"
      >
        <div className="space-y-2">
          <Label htmlFor="observacoes" className="sr-only">Observações Gerais</Label>
          <Textarea
            id="observacoes"
            value={formData.observacoes}
            onChange={(e) => onFormDataChange({ ...formData, observacoes: e.target.value })}
            placeholder="Observações adicionais sobre a tarefa..."
            className="min-h-[120px] resize-y"
          />
        </div>
      </SectionCard>

      {/* Rodapé de ações */}
      <div className="sticky bottom-0 -mx-6 px-6 py-3 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 flex justify-end gap-3">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="min-w-[160px]"
        >
          {isSubmitting ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
              Salvando...
            </>
          ) : (
            'Salvar Tarefa'
          )}
        </Button>
      </div>
    </form>
  );
};
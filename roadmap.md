# Roadmap

## Transferência de Histórico Comercial
- [x] Validar 4 cenários em banco de teste isolado (v3: 15 falhas; v4: 50 de 50)
- [x] Revisão da v4 pedida pelo usuário (v5: 55 de 55 no banco de teste): correção administrativa indica o crédito corrigido (sem atribuição automática quando há vários); retirar reatribuição; fotos de supervisor em filial adicional; testes funcionais objetivos
- [x] Ajustes finais pedidos na v5 (v6, 44/44 testes isolados): alteração administrativa nunca gera venda nova (inclusive sem venda anterior); correção de venda mantém créditos, itens, saldo e situação coerentes
- [ ] Etapa 1 — SQL v6 (/mnt/documents/transferencia-historico-etapa1-v6.sql) aprovado pelo usuário; transferência nasce desabilitada
- [ ] Etapa 2 — SQL dos cálculos (Meu Dia, Funil, CRM, relatórios) aprovado; só então habilitar. Incluir: Funil mostrar vendido pela negociação; exclusão de usuário com histórico transferido
- [ ] Aplicar migration e testes rollback-only (sem registros reais)
- [ ] Gestão de Usuários: "Transferir Histórico Comercial" (origem, destino, prévia, confirmação, histórico)
- [ ] CRM: aba "Histórico recebido" (somente consulta, autor original)
- [ ] Preview para validação; não publicar sem autorização

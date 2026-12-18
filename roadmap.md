# Roadmap

## Transferência de Histórico Comercial
- [x] Validar 4 cenários em banco de teste isolado (v3: 15 falhas; v4: 50 de 50)
- [ ] Etapa 1 — SQL v4 (/mnt/documents/transferencia-historico-etapa1-v4.sql) aprovado pelo usuário; transferência nasce desabilitada
- [ ] Etapa 2 — SQL dos cálculos (Meu Dia, Funil, CRM, relatórios) aprovado; só então habilitar. Incluir: Funil mostrar vendido pela negociação; exclusão de usuário com histórico transferido
- [ ] Decisão do usuário: corrigir leitura de fotos por supervisores (falha pré-existente em can_access_media_object)
- [ ] Aplicar migration e testes rollback-only (sem registros reais)
- [ ] Gestão de Usuários: "Transferir Histórico Comercial" (origem, destino, prévia, confirmação, histórico)
- [ ] CRM: aba "Histórico recebido" (somente consulta, autor original)
- [ ] Preview para validação; não publicar sem autorização

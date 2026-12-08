# Nova estrutura de treinamentos — resultado (08/12/2026)

Migração executada em transação única no banco real. Testes em banco isolado PostgreSQL 17 (`docs/treinamentos_testes/run.sh`): 40/40 verificações aprovadas, cobrindo os 18 testes previstos e os ajustes da revisão (realizado futuro, Meta vencida, Televendas por vínculo, filtro por classificação CRM, metas congeladas, inativos/não aprovados, leitura direta de tabelas).

Banco real após a migração: hashes de `trainings` (332) e `training_catalog` (181) idênticos aos anteriores; backups 332/181; todos arquivados; ciclo 01/11/2026–31/10/2027 ativo; nenhuma atribuição, lote ou meta congelada (sem dados fictícios); gatilhos originais reativados; função de resumo de visitas/ligações inalterada. Sem login: interfaces e tabelas de backup negadas.

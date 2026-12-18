# Project Architecture Rules

- Route imports retry transport failures only, inside an ErrorBoundary; module recovery uses appUpdate's verified reload so offline work is never discarded.

- Bulk activity PDFs use RLS-scoped keyset task listing and revalidate each activity before strict hydration through generateReportPDF; generators return their existing PDF as a Blob only for ZIP export, leaving individual downloads unchanged.

- Base JD visibility uses useJdAdminAccess with the server has_role check, not the legacy profile role; multi-role administrators must retain access and import authorization stays server-side.

- Special Conditions loads date-scoped rows through RLS with ascending-ID keyset pages of at most 1,000; only complete results feed the table, indicators and Excel, preventing truncated totals.
- Special Conditions period, type validation, manual margin parsing and weighted-margin math live in src/lib/specialConditions.ts so their business rules remain independently testable.
- Special Conditions Excel mapping (src/lib/specialConditionExcel.ts) is shared by export and validation so they match.

- The Regularização PDF uses the official RZK Agro A4 letterhead extracted from the supplied DOCX as a full-page background on every page, preserving visual fidelity and safe content margins.
- Updates never drop SW/precache; offline start: offlineReadiness/offlineProfile; sw.js = one-file generateSW + build-time sw-prelude.js (cookie-less; refuses foreign index.html).
- App update flow lives only in src/lib/appUpdate.ts: reload only once the new version is reachable and installed, capped retries, route-change updates when idle; cookie-less fetches, clears only `__dpl`.
- Validação e Regularização de Máquinas filial selection lives only in src/lib/parkFilialScope.ts and the park/regularization RPCs' p_filial_ids/p_include_sem_filial; the server (equipment_park_scope) is the authority, so the UI never widens scope.
- The two machine panels initialize local selection through useParkFilialSelection and gate data requests until ready; header changes do not reinitialize selection, and explicit scope requests send no legacy active-filial override.
- Situação JD (v3) is computed live inside jd_audit_status_of from all checklists (first by start_date,id per normalized chassis = ok, later = duplicado); it stays internal so report RPCs enforce visibility, and legacy JD base/import tables are kept untouched.
- Projeção reads and writes only through SECURITY DEFINER RPCs (tables have no client grants); its consolidation and Excel-import rules live in src/lib/projection.ts and the panel totals only the selected week (rowsForWeek), never summing weeks or borrowing another week.
- Projection initial week uses the complete authorized monthly panel before visual filters; latch selection per period and authorization scope so filters and refetches never override manual choices.
- Projection table metrics use the shared projection helper: risk money stays additive while its percentage uses (without-risk + risk)/goal on consolidated totals; consolidated week-over-week variation compares matched branches with prior entries to avoid treating first entries as growth.
- Weekly projection money inputs use NumericFormat for caret-aware BRL formatting and keep ungrouped decimal strings until strict conversion at save, avoiding cents-shifting masks.
- Projeção full access is decided only by projection_is_admin() on the server, mirrored by hasProjectionFullAccess in src/lib/projection.ts, so UI and database grant by role identically.
- CRM indicator colours are semantic tokens (--metric-activities/visits/calls/clients, --day-selected*, --progress-*) defined for light and dark in src/index.css and used on icons, numbers and small details only; components must not hardcode colour utilities so contrast stays correct in both themes.
- Análise Gerencial loads the complete RLS-scoped task selection through useInfiniteSalesData and shares it across all four views; metricsFromTasks preserves the existing status/value formulas after all filters, while Exibir limits only rendered rows. Divisional, multi-branch and commercial-function selections narrow the authorized scope and never widen permissions.
- Task save failures are logged via src/lib/taskSaveErrors.ts into task_save_errors (insert-own, admin-read) with sanitized messages; logging never throws, so a log failure cannot block saving.
- Commercial status selection uses salesStatusFields in src/lib/salesStatus.ts (last choice wins, incompatible fields cleared); auto-opportunity uses the hook-free ensureOpportunityForTask with opportunitySalesType so prospects never become Venda Total.
- Agenda Semanal function filter derives commercial function from profiles.role plus the Tele Vendas filial (src/lib/crmSellerFunction.ts), display-only and never used for authorization; with a function filter the day totals reuse the loaded range activities with the RPC's counting rule, since the RPC accepts one responsible only.
- Agenda de Férias overview/simultaneous-vacation grouping lives in src/lib/vacationOverview.ts (presentation only, over already RLS-scoped rows) so its date rules stay testable.
- Training management stays in CRM while CRM and Meu Dia share the same cycle-scoped assignment/progress RPCs; operational-function assignment follows the CRM classifier rather than authorization roles, and unscheduled required courses never enter the overdue activity block.
- Training privileged logic lives in private.* SECURITY DEFINER functions behind public SECURITY INVOKER wrappers that require an active, approved caller; closed cycles read goals from training_cycle_frozen_goals so later profile changes never rewrite history.
- Meu Dia team summary aggregates once per request with member+alias ids so indexes apply.

- Commercial activity goals resolve through private.my_day_activity_goal over the existing configuration table; operational overrides apply to requested functions, while legacy fallbacks preserve other functions' effective goals.
- Commercial performance uses authorized Meu Dia summaries and alias-aware periods; visits/calls use the CRM task_followups source with distinct task-or-followup IDs, never commercial return status; helpers cap each activity before averaging individuals.
- Commercial performance and reports share a pure core in supabase/functions/_shared/commercialReportCore.ts, re-exported by src/lib helpers; preview, PDF, WhatsApp, internal notices and email HTML use the same calculations.

- Notification data is accessed only through active-approved RPCs with private privilege implementations; schedules are three paused weekly jobs, recipients use active multi-branch membership and operational functions, and generation queries as each recipient then restores context.
- Sharing loads CRM results only when its dialog opens; unique clients use a canonical code/name identity across the selected scope instead of summing per-branch counts; name-only rows merge with a code only on an unambiguous name match.

- Notification history visibility and marking revalidate current roles and branch membership through the same private predicate; rollback-only database tests catch only their exclusive SQLSTATE plus exact message so unexpected failures propagate.
- Pending activities open the existing TaskEditModal only through useTaskEditor (src/components/tasks/TaskEditorProvider.tsx); it opens as a dialog over the origin screen (filters/scroll preserved), relies on RLS for edit permission, and on save/close invalidates task-related queries via src/lib/taskEditorRefresh.ts so CRM, Meu Dia and notifications counters refresh.
- RAC uses live RPCs; queued IDs link before removal; transfers use rac_transfer; filters scope only via get_rac_filial_scope, state in URL, never widen.
- Meu Dia scopes team and detail RPCs by selected and authorized branches; sharing reuses that selection.
- Task edit/view/PDF read all negotiations via get_task_opportunity_snapshot; edit uses the first, view/PDF sum all.
- Boot protection only in index.html: one SW update-then-reload per tab, else Recarregar; never clears storage.
- Transferência de Histórico Comercial: o autor fica em tasks.created_by; o responsável atual e as vendas por vendedor ficam em task_commercial_responsibles/commercial_sale_credits (sem acesso direto do app, só RPCs); cálculos de vendas e pendências usam os helpers private.cht_* para que, sem transferência, o resultado seja idêntico; telas usam src/lib/historyTransfer.ts e src/hooks/useHistoryTransfer.ts.

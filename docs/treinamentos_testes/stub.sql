do $$begin create role anon; exception when others then null; end$$; do $$begin create role authenticated; exception when others then null; end$$; do $$begin create role service_role; exception when others then null; end$$;
create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
grant usage on schema auth to authenticated, anon; grant usage on schema public to authenticated, anon;
create type app_role as enum ('manager','supervisor','rac','consultant','sales_consultant','technical_consultant','admin','cpa','csa');
create table filiais(id uuid primary key, nome text);
create table profiles(user_id uuid primary key, name text, filial_id uuid, role text, approval_status text default 'approved', employment_status text default 'active');
create table user_filiais(user_id uuid, filial_id uuid, active bool default true);
create table user_roles(user_id uuid, role app_role);
create table user_account_links(alias_user_id uuid);
create table activity_goal_settings(active bool, activity_type text, role text, target_value int, period_type text, weekdays_only bool);
create table tasks(created_by uuid, task_type text, start_date date, next_action_date date, status text);
create table visit_schedules(seller_id uuid, status text, planned_date date);
create table task_followups(responsible_user_id uuid, followup_status text, next_return_date date);
create table training_catalog(id uuid primary key default gen_random_uuid(), name text constraint training_catalog_name_key unique, default_hours numeric, active bool default true, counts_for_goal bool default true, created_at timestamptz default now(), updated_at timestamptz default now());
create table trainings(id uuid primary key default gen_random_uuid(), name text, training_date date, training_time time, hours numeric, user_id uuid, user_name text, filial_id uuid, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(), status text, training_catalog_id uuid);
create function update_updated_at_column() returns trigger language plpgsql as $$begin NEW.updated_at=now(); return NEW; end$$;
create function has_role(_user_id uuid, _role app_role) returns bool language sql stable security definer as $$select exists(select 1 from user_roles r join profiles p on p.user_id=r.user_id where r.user_id=_user_id and r.role=_role and p.approval_status='approved' and p.employment_status='active')$$;
create function is_active_approved_user() returns bool language sql stable security definer as $$select exists(select 1 from profiles where user_id=auth.uid() and approval_status='approved' and employment_status='active')$$;
create function resolve_primary_user_id(p_user_id uuid) returns uuid language sql stable as $$select p_user_id$$;
create function my_day_role_of(p_user_id uuid) returns text language sql stable as $$select coalesce((select role::text from user_roles where user_id=p_user_id order by role::text limit 1),(select role from profiles where user_id=p_user_id))$$;
create function get_user_filial_ids_internal(p_user_id uuid) returns uuid[] language sql stable as $$select array_agg(x) from (select filial_id x from profiles where user_id=p_user_id union select filial_id from user_filiais where user_id=p_user_id and active) s$$;
create function effective_filial_ids(p_filial_id uuid) returns uuid[] language sql stable as $$select case when p_filial_id = any(get_user_filial_ids_internal(auth.uid())) then array[p_filial_id] else array[]::uuid[] end$$;
create function my_day_scope() returns table(user_id uuid, role text, filial_id uuid, scope text) language plpgsql stable as $$begin
 if not exists(select 1 from profiles where profiles.user_id=auth.uid() and approval_status='approved' and employment_status='active') then raise exception 'Acesso negado: usuário não aprovado ou inativo'; end if;
 return query select p.user_id,p.role,p.filial_id,case when has_role(p.user_id,'admin') or has_role(p.user_id,'manager') then 'global' when has_role(p.user_id,'supervisor') then 'filial' else 'self' end from profiles p where p.user_id=auth.uid(); end$$;
create function my_day_context() returns table(user_id uuid, role text) language sql stable as $$select user_id, role from profiles where user_id=auth.uid()$$;
create function my_day_assert_target(p_user_id uuid, p_filial_id uuid) returns table(user_id uuid, role text) language plpgsql stable as $$
declare s record; begin select * into s from my_day_scope();
 if p_user_id is null or p_user_id=s.user_id then return query select s.user_id, s.role; return; end if;
 if s.scope='self' or (s.scope='filial' and not exists(select 1 from profiles p where p.user_id=p_user_id and p.filial_id=any(get_user_filial_ids_internal(s.user_id)))) then raise exception 'Acesso negado' using errcode='42501'; end if;
 return query select p.user_id, p.role from profiles p where p.user_id=p_user_id; end$$;
create function my_day_summary_build(p_user_id uuid, p_role text) returns jsonb language sql stable as $$select jsonb_build_object('visits',(select count(*) from tasks where created_by=p_user_id),'trainings','{}'::jsonb)$$;
create function trainings_enforce_snapshot() returns trigger language plpgsql as $$begin if auth.uid() is null then raise exception 'Usuário não autenticado'; end if; NEW.updated_at:=now(); return NEW; end$$;
create trigger trg_trainings_enforce_snapshot before insert or update on trainings for each row execute function trainings_enforce_snapshot();
create trigger trg_training_catalog_updated_at before update on training_catalog for each row execute function update_updated_at_column();
insert into filiais values ('a0000000-0000-0000-0000-000000000001','Mineiros'),('a0000000-0000-0000-0000-000000000002','Tele Vendas'),('a0000000-0000-0000-0000-000000000003','Vila Rica'),('a0000000-0000-0000-0000-000000000004','Outra');
insert into profiles(user_id,name,filial_id,role) values
('b0000000-0000-0000-0000-000000000001','Admin','a0000000-0000-0000-0000-000000000001','manager'),
('b0000000-0000-0000-0000-000000000002','Sup','a0000000-0000-0000-0000-000000000001','supervisor'),
('b0000000-0000-0000-0000-000000000003','RacMineiros','a0000000-0000-0000-0000-000000000001','rac'),
('b0000000-0000-0000-0000-000000000004','TeleGerente','a0000000-0000-0000-0000-000000000002','manager'),
('b0000000-0000-0000-0000-000000000005','ConsAdicTele','a0000000-0000-0000-0000-000000000003','consultant'),
('b0000000-0000-0000-0000-000000000006','CepVila','a0000000-0000-0000-0000-000000000003','cep'),
('b0000000-0000-0000-0000-000000000007','ForaEscopo','a0000000-0000-0000-0000-000000000004','consultant'),
('b0000000-0000-0000-0000-000000000008','SupTele','a0000000-0000-0000-0000-000000000002','supervisor'),
('b0000000-0000-0000-0000-000000000009','Inativo','a0000000-0000-0000-0000-000000000001','manager');
update profiles set employment_status='inactive' where name='Inativo';
insert into user_filiais values ('b0000000-0000-0000-0000-000000000005','a0000000-0000-0000-0000-000000000002',true),('b0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003',true);
insert into user_roles values ('b0000000-0000-0000-0000-000000000001','admin'),('b0000000-0000-0000-0000-000000000001','manager'),('b0000000-0000-0000-0000-000000000002','supervisor'),('b0000000-0000-0000-0000-000000000003','rac'),('b0000000-0000-0000-0000-000000000005','consultant'),('b0000000-0000-0000-0000-000000000006','consultant'),('b0000000-0000-0000-0000-000000000007','consultant'),('b0000000-0000-0000-0000-000000000008','supervisor'),('b0000000-0000-0000-0000-000000000009','admin');
insert into training_catalog(name,default_hours) values ('Antigo A',8),('Antigo B',4);
set t.uid='b0000000-0000-0000-0000-000000000001';
insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Antigo A', date '2026-03-01', 8, 'b0000000-0000-0000-0000-000000000003','nao_realizado', id from training_catalog where name='Antigo A';
insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Antigo B', date '2026-12-01', 4, 'b0000000-0000-0000-0000-000000000003','pendente', id from training_catalog where name='Antigo B';
insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Antigo A', date '2026-05-01', 8, 'b0000000-0000-0000-0000-000000000005','realizado', id from training_catalog where name='Antigo A';
reset t.uid;
insert into tasks values ('b0000000-0000-0000-0000-000000000003','visita',current_date,current_date-1,'pending');
insert into visit_schedules values ('b0000000-0000-0000-0000-000000000003','planejado',current_date-2);
insert into task_followups values ('b0000000-0000-0000-0000-000000000003','pendente',current_date-1);

\set ON_ERROR_STOP on
BEGIN;

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$$;

CREATE TYPE public.app_role AS ENUM ('manager','supervisor','rac','consultant','sales_consultant','technical_consultant','admin','cpa','csa');
CREATE TABLE public.filiais (id uuid PRIMARY KEY, nome text NOT NULL);
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY,
  name text,
  filial_id uuid REFERENCES public.filiais(id),
  role public.app_role,
  approval_status text NOT NULL,
  employment_status text NOT NULL,
  email text
);
CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, UNIQUE(user_id, role));
CREATE TABLE public.user_filiais (user_id uuid NOT NULL, filial_id uuid NOT NULL, active boolean NOT NULL DEFAULT true);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id
    WHERE ur.user_id=_user_id AND ur.role=_role
      AND p.approval_status='approved' AND p.employment_status='active'
  );
$$;
CREATE OR REPLACE FUNCTION public.get_user_filial_ids_internal(p_user_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_remove(array_agg(DISTINCT fid), NULL), '{}'::uuid[])
  FROM (
    SELECT p.filial_id AS fid FROM public.profiles p
    WHERE p.user_id=p_user_id AND p.approval_status='approved' AND p.employment_status='active'
    UNION
    SELECT uf.filial_id FROM public.user_filiais uf
    JOIN public.profiles p2 ON p2.user_id=uf.user_id
    WHERE uf.user_id=p_user_id AND uf.active
      AND p2.approval_status='approved' AND p2.employment_status='active'
  ) s;
$$;
CREATE OR REPLACE FUNCTION public.effective_filial_ids(p_filial_id uuid DEFAULT NULL::uuid)
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid:=auth.uid(); v_global boolean; v_allowed uuid[]; v_primary uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  v_global:=public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager');
  IF p_filial_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.filiais f WHERE f.id=p_filial_id) THEN
    RAISE EXCEPTION 'Filial inexistente' USING ERRCODE='42501';
  END IF;
  IF v_global THEN RETURN CASE WHEN p_filial_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_filial_id] END; END IF;
  v_allowed:=public.get_user_filial_ids_internal(v_uid);
  IF coalesce(array_length(v_allowed,1),0)=0 THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF p_filial_id IS NOT NULL THEN
    IF NOT(p_filial_id=ANY(v_allowed)) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
    RETURN ARRAY[p_filial_id];
  END IF;
  SELECT p.filial_id INTO v_primary FROM public.profiles p
  WHERE p.user_id=v_uid AND p.approval_status='approved' AND p.employment_status='active';
  RETURN CASE WHEN v_primary IS NULL THEN v_allowed ELSE ARRAY[v_primary] END;
END;
$$;

\i docs/CRM_SUPERVISOR_CONSULTORES_MULTIFILIAL.sql

INSERT INTO public.filiais VALUES
('3aff6a7c-2264-4395-8132-b6e14ea0a2a0','Porto Alegre do Norte'),
('1e37252a-1992-4778-b009-0528646a29c2','Vila Rica'),
('9244b8f2-50cc-4939-9b29-980c926a04da','Mineiros'),
('842b90c3-f04a-427c-a540-b5c95df1dff4','Tele Vendas'),
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Filial não autorizada');

INSERT INTO public.profiles(user_id,name,filial_id,role,approval_status,employment_status,email) VALUES
('1173554e-202c-46c8-b96b-096adde568bf','Dener Ariel Jurack Ferrari','3aff6a7c-2264-4395-8132-b6e14ea0a2a0','supervisor','approved','active','dener@interno.invalid'),
('b2f35f12-95e2-43fb-ae96-7ce4e0ca5299','Gabriel Oliveira da Silva','3aff6a7c-2264-4395-8132-b6e14ea0a2a0','sales_consultant','approved','active','gabriel.o@interno.invalid'),
('6668c310-2728-4f0b-9f70-307be439db9e','LUCAS PEREIRA DA SILVA','1e37252a-1992-4778-b009-0528646a29c2','sales_consultant','approved','active','lucas@interno.invalid'),
('9772f518-1f3e-49db-8536-2648d1ca1959','Robson Gil','1e37252a-1992-4778-b009-0528646a29c2','supervisor','approved','active','robson.gil@interno.invalid'),
('5f76bc71-5e7a-49f3-b567-b79de6e280fc','Welbe Sobrinho Rodrigues','9244b8f2-50cc-4939-9b29-980c926a04da','supervisor','approved','active','welbe@interno.invalid'),
('b2c260d4-cb9f-4a1b-bb8f-2df65f5dfcf5','JOSE WILAMES DOS SANTOS LINS','9244b8f2-50cc-4939-9b29-980c926a04da','sales_consultant','approved','active','jose@interno.invalid'),
('254d5706-c163-43c5-9490-12fb42eb71b4','GABRIEL CARRIJO PEREIRA','842b90c3-f04a-427c-a540-b5c95df1dff4','manager','approved','active','gabriel.c@interno.invalid'),
('f646af56-a691-42af-98e3-7568f530d93a','Guilherme Loureiro de Morais','842b90c3-f04a-427c-a540-b5c95df1dff4','manager','approved','active','guilherme@interno.invalid'),
('70991306-7688-4a3f-b340-b9b68a863622','Airton Pereira Duarte','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','manager','approved','active','airton@interno.invalid'),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Admin teste','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','admin','approved','active','admin@interno.invalid'),
('cccccccc-cccc-cccc-cccc-cccccccccccc','Inativo','1e37252a-1992-4778-b009-0528646a29c2','sales_consultant','approved','inactive','inativo@interno.invalid'),
('dddddddd-dddd-dddd-dddd-dddddddddddd','Não aprovado','1e37252a-1992-4778-b009-0528646a29c2','sales_consultant','pending','active','pendente@interno.invalid');
INSERT INTO public.user_roles SELECT user_id,role FROM public.profiles WHERE user_id NOT IN ('cccccccc-cccc-cccc-cccc-cccccccccccc','dddddddd-dddd-dddd-dddd-dddddddddddd');
INSERT INTO public.user_filiais VALUES
('1173554e-202c-46c8-b96b-096adde568bf','1e37252a-1992-4778-b009-0528646a29c2',true),
('5f76bc71-5e7a-49f3-b567-b79de6e280fc','842b90c3-f04a-427c-a540-b5c95df1dff4',true);

CREATE FUNCTION pg_temp.tq(u uuid,r text,q text) RETURNS bigint LANGUAGE plpgsql AS $b$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claims',CASE WHEN u IS NULL THEN json_build_object('role',r) ELSE json_build_object('sub',u,'role',r) END::text,true);
  EXECUTE 'SET LOCAL ROLE '||r;
  EXECUTE q INTO n;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims','',true);
  RETURN n;
EXCEPTION WHEN OTHERS THEN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims','',true);
  RETURN -1;
END;
$b$;
CREATE FUNCTION pg_temp.ck(label text,ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(ok,false) THEN RAISE EXCEPTION 'FALHOU: %',label; END IF;
  RAISE NOTICE 'PASSOU: %',label;
END;
$$;

DO $$
DECLARE n bigint; expected bigint; result text;
BEGIN
  n:=pg_temp.tq('1173554e-202c-46c8-b96b-096adde568bf','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''3aff6a7c-2264-4395-8132-b6e14ea0a2a0'')');
  PERFORM pg_temp.ck('Dener identifica a equipe da filial principal',n=2);
  n:=pg_temp.tq('1173554e-202c-46c8-b96b-096adde568bf','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''1e37252a-1992-4778-b009-0528646a29c2'')');
  PERFORM pg_temp.ck('Dener identifica Lucas e equipe da filial adicional',n=2);
  n:=pg_temp.tq('1173554e-202c-46c8-b96b-096adde568bf','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'')');
  PERFORM pg_temp.ck('Dener não acessa filial não autorizada',n=-1);
  n:=pg_temp.tq('5f76bc71-5e7a-49f3-b567-b79de6e280fc','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''9244b8f2-50cc-4939-9b29-980c926a04da'')');
  PERFORM pg_temp.ck('Welbe identifica a equipe da filial principal',n=2);
  n:=pg_temp.tq('5f76bc71-5e7a-49f3-b567-b79de6e280fc','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''842b90c3-f04a-427c-a540-b5c95df1dff4'')');
  PERFORM pg_temp.ck('Welbe identifica a equipe de Tele Vendas',n=2);
  n:=pg_temp.tq('5f76bc71-5e7a-49f3-b567-b79de6e280fc','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'')');
  PERFORM pg_temp.ck('Welbe não acessa filial não autorizada',n=-1);
  SELECT count(*) INTO expected FROM public.profiles WHERE approval_status='approved' AND employment_status='active';
  n:=pg_temp.tq('70991306-7688-4a3f-b340-b9b68a863622','authenticated','SELECT count(*) FROM public.get_filtered_consultants(NULL)');
  PERFORM pg_temp.ck('Gerente mantém acesso geral',n=expected);
  n:=pg_temp.tq('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','authenticated','SELECT count(*) FROM public.get_filtered_consultants(NULL)');
  PERFORM pg_temp.ck('Administrador mantém acesso geral',n=expected);
  n:=pg_temp.tq('6668c310-2728-4f0b-9f70-307be439db9e','authenticated','SELECT count(*) FILTER (WHERE user_id<>''6668c310-2728-4f0b-9f70-307be439db9e'') FROM public.get_filtered_consultants(NULL)');
  PERFORM pg_temp.ck('Consultor continua limitado ao próprio cadastro',n=0);
  n:=pg_temp.tq(NULL,'authenticated','SELECT count(*) FROM public.get_filtered_consultants(NULL)');
  PERFORM pg_temp.ck('Sessão autenticada sem identidade é bloqueada',n=-1);
  n:=pg_temp.tq('1173554e-202c-46c8-b96b-096adde568bf','anon','SELECT count(*) FROM public.get_filtered_consultants(NULL)');
  PERFORM pg_temp.ck('Acesso anônimo não tem permissão de execução',n=-1);
  SELECT pg_get_function_result(p.oid) INTO result FROM pg_proc p JOIN pg_namespace nsp ON nsp.oid=p.pronamespace WHERE nsp.nspname='public' AND p.proname='get_filtered_consultants';
  PERFORM pg_temp.ck('Resultado contém somente os quatro campos operacionais',result='TABLE(user_id uuid, name text, filial_id uuid, role text)' AND result NOT ILIKE '%email%');
  UPDATE public.user_filiais SET active=false WHERE user_id='1173554e-202c-46c8-b96b-096adde568bf' AND filial_id='1e37252a-1992-4778-b009-0528646a29c2';
  n:=pg_temp.tq('1173554e-202c-46c8-b96b-096adde568bf','authenticated','SELECT count(*) FROM public.get_filtered_consultants(''1e37252a-1992-4778-b009-0528646a29c2'')');
  PERFORM pg_temp.ck('Vínculo adicional desativado deixa de autorizar a filial',n=-1);
END;
$$;

ROLLBACK;

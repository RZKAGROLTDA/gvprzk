CREATE OR REPLACE FUNCTION private.cht_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $$ SELECT true $$;
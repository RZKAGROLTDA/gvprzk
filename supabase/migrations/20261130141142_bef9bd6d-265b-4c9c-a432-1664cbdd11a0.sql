CREATE TABLE public.task_save_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  stage text NOT NULL,
  submission_id text,
  task_id uuid,
  task_type text,
  error_code text,
  error_message text,
  app_build text,
  online boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.task_save_errors TO authenticated;
GRANT SELECT ON public.task_save_errors TO authenticated;
GRANT ALL ON public.task_save_errors TO service_role;
ALTER TABLE public.task_save_errors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users log own save errors" ON public.task_save_errors
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND char_length(coalesce(error_message,'')) <= 1000 AND char_length(stage) <= 60);
CREATE POLICY "Admins read save errors" ON public.task_save_errors
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE INDEX task_save_errors_user_idx ON public.task_save_errors (user_id, occurred_at DESC);
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
// IA de Meus Clientes desativada em 21/12/2026: este processamento não chama nenhum serviço de IA.
// A tabela e as funções de resumo permanecem no banco, sem uso.
Deno.serve(req => req.method === 'OPTIONS'
  ? new Response('ok', { headers: corsHeaders })
  : new Response(JSON.stringify({ disabled: true, error: 'O resumo com IA está desativado.' }), { status: 410, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }));

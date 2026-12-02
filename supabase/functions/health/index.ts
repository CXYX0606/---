// health Edge Function —— 健康检查端点
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve((req) => {
  return new Response(
    JSON.stringify({ ok: true, service: 'campushub', ts: Date.now() }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  );
});
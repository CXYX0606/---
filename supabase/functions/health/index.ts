// health Edge Function —— 健康检查端点
import { handlePreflight, corsHeaders } from '../_shared/cors.ts';

Deno.serve((req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  const origin = req.headers.get('origin');
  return new Response(
    JSON.stringify({ ok: true, service: 'campushub', ts: Date.now() }),
    { status: 200, headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' } }
  );
});
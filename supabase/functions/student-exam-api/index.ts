// Supabase Edge Function: student-exam-api
// Provides a rate-limited, CORS-safe HTTP endpoint wrapping the student exam RPCs.
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Simple per-instance sliding window rate limit (best-effort on Edge)
const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateMap.get(key);
  if (!entry || entry.resetAt < now) {
    rateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed. Use POST." }, 405);
  }

  const clientIp = req.headers.get("x-forwarded-for") ?? "unknown";
  if (!checkRateLimit(clientIp)) {
    return json({ ok: false, error: "Too many requests. Please slow down." }, 429);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ ok: false, error: "Edge Function environment secrets are missing." }, 500);
    }

    const { action, payload } = await req.json();
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const rpcMap: Record<string, string> = {
      create_session: "student_create_session",
      portal: "get_student_portal_data",
      quiz_summary: "get_quiz_public_summary",
      join: "student_join_quiz",
      save_answer: "student_save_answer",
      tab_switch: "student_record_tab_switch",
      check_state: "student_check_exam_state",
      submit: "student_submit_attempt",
      retest_request: "student_submit_retest_request",
      result_detail: "student_get_result_detail",
      leaderboard: "get_quiz_leaderboard",
    };

    const rpcName = rpcMap[action];
    if (!rpcName) {
      return json({ ok: false, error: `Unsupported action: "${String(action)}"` }, 400);
    }

    const { data, error } = await supabase.rpc(rpcName, payload ?? {});
    if (error) {
      return json({ ok: false, action, error: error.message }, 400);
    }

    return json((data as Record<string, unknown>) ?? { ok: true }, 200);
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

// Supabase Edge Function: bulk-create-teacher
// Admin-only endpoint to provision teacher/admin accounts using Employee ID (no email required).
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

function employeeIdToInternalEmail(employeeId: string): string {
  const slug = employeeId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `${slug}@staff.sscd.local`;
}

serve(async (req) => {
  const requestId = crypto.randomUUID().slice(0, 8);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  console.log(`[bulk-create-teacher:${requestId}] Entered function`, {
    method: req.method,
    hasAuthorization: Boolean(req.headers.get("Authorization")),
    hasApiKey: Boolean(req.headers.get("apikey")),
    authPrefix: (req.headers.get("Authorization") ?? "").split(" ")[0] || "none",
  });

  if (req.method !== "POST") {
    return json({ ok: false, stage: "method", error: "Method not allowed. Use POST." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      console.error(`[bulk-create-teacher:${requestId}] Missing env vars`, {
        hasUrl: Boolean(supabaseUrl),
        hasAnon: Boolean(supabaseAnonKey),
        hasServiceRole: Boolean(serviceRoleKey),
      });
      return json({ ok: false, stage: "config", error: "Edge Function environment secrets are missing." }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch) {
      console.warn(`[bulk-create-teacher:${requestId}] Missing or malformed Bearer header`);
      return json({ ok: false, stage: "auth_header", error: "Missing or invalid Authorization Bearer header." }, 401);
    }
    const token = bearerMatch[1].trim();

    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerData, error: callerErr } = await anonClient.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      console.warn(`[bulk-create-teacher:${requestId}] auth.getUser failed`, {
        code: callerErr?.code ?? null,
        message: callerErr?.message ?? "No user returned",
      });
      return json({
        ok: false,
        stage: "get_user",
        error: `Unauthorized: Invalid or expired session (${callerErr?.message ?? "no user"}).`,
      }, 401);
    }

    const callerId = callerData.user.id;
    console.log(`[bulk-create-teacher:${requestId}] JWT verified for user`, {
      userIdPrefix: callerId.slice(0, 8),
    });

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerProfile, error: profErr } = await serviceClient
      .from("profiles")
      .select("role, is_active, full_name")
      .eq("id", callerId)
      .maybeSingle();

    if (profErr) {
      console.error(`[bulk-create-teacher:${requestId}] profiles lookup error`, {
        code: profErr.code ?? null,
        message: profErr.message,
      });
      return json({
        ok: false,
        stage: "profile_lookup",
        code: profErr.code ?? "DB_ERROR",
        error: `Database error while checking admin profile: ${profErr.message}`,
      }, 403);
    }

    if (!callerProfile) {
      console.warn(`[bulk-create-teacher:${requestId}] No profile row for authenticated user`, {
        userIdPrefix: callerId.slice(0, 8),
      });
      return json({
        ok: false,
        stage: "profile_missing",
        error: "Forbidden: No matching profile found in public.profiles for this authenticated account.",
      }, 403);
    }

    const normalizedRole = String(callerProfile.role ?? "").trim().toLowerCase();
    const isAdminActive = normalizedRole === "admin" && callerProfile.is_active === true;

    console.log(`[bulk-create-teacher:${requestId}] Profile authorization check`, {
      role: normalizedRole,
      is_active: callerProfile.is_active,
      allowed: isAdminActive,
    });

    if (!isAdminActive) {
      return json({
        ok: false,
        stage: "role_check",
        error: `Forbidden: Active administrator privileges required (role="${normalizedRole || "none"}", is_active=${String(callerProfile.is_active)}).`,
      }, 403);
    }

    const body = await req.json();
    const fullName = String(body.full_name ?? "").trim();
    const employeeId = String(body.employee_id ?? "").trim().toUpperCase();
    const department = String(body.department ?? "Computer Science & Engineering").trim();
    const role = body.role === "admin" ? "admin" : "teacher";
    const isActive = body.is_active !== false;
    const password = String(body.password ?? "").trim();

    if (!fullName || !employeeId) {
      return json({ ok: false, stage: "validation", error: "Full Name and Employee ID are required." }, 400);
    }
    if (password.length < 6) {
      return json({ ok: false, stage: "validation", error: "Initial password must be at least 6 characters." }, 400);
    }

    // Prevent duplicate Employee IDs (case-insensitive)
    const { data: existing, error: dupErr } = await serviceClient
      .from("profiles")
      .select("id, employee_id")
      .ilike("employee_id", employeeId)
      .maybeSingle();

    if (dupErr) {
      console.error(`[bulk-create-teacher:${requestId}] duplicate check error`, {
        code: dupErr.code ?? null,
        message: dupErr.message,
      });
      return json({ ok: false, stage: "duplicate_check", error: dupErr.message }, 400);
    }

    if (existing) {
      return json({ ok: false, stage: "duplicate", error: `Duplicate Employee ID: "${employeeId}" is already registered.` }, 409);
    }

    const internalEmail = employeeIdToInternalEmail(employeeId);

    const { data: created, error: createErr } = await serviceClient.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, employee_id: employeeId, role },
    });

    if (createErr || !created?.user) {
      console.error(`[bulk-create-teacher:${requestId}] auth.admin.createUser failed`, {
        code: createErr?.code ?? null,
        message: createErr?.message ?? "No user returned",
      });
      return json({ ok: false, stage: "create_auth_user", error: createErr?.message ?? "Failed to create auth user." }, 400);
    }

    const { error: insertErr } = await serviceClient.from("profiles").insert({
      id: created.user.id,
      email: internalEmail,
      full_name: fullName,
      employee_id: employeeId,
      role,
      department,
      is_active: isActive,
    });

    if (insertErr) {
      console.error(`[bulk-create-teacher:${requestId}] profile insert failed; rolling back auth user`, {
        code: insertErr.code ?? null,
        message: insertErr.message,
      });
      await serviceClient.auth.admin.deleteUser(created.user.id);
      return json({ ok: false, stage: "insert_profile", error: insertErr.message }, 400);
    }

    await serviceClient.from("audit_logs").insert({
      actor_id: callerId,
      actor_name: callerProfile.full_name ?? "Admin",
      actor_role: "admin",
      action: "STAFF_ACCOUNT_CREATED",
      entity_type: "profile",
      entity_id: created.user.id,
      details: { full_name: fullName, employee_id: employeeId, role, is_active: isActive },
    });

    console.log(`[bulk-create-teacher:${requestId}] Staff account created successfully`, {
      employee_id: employeeId,
      role,
    });

    return json({
      ok: true,
      id: created.user.id,
      employee_id: employeeId,
      role,
    }, 200);
  } catch (err) {
    console.error(`[bulk-create-teacher:${requestId}] Unhandled error`, err instanceof Error ? err.message : String(err));
    return json({ ok: false, stage: "unhandled", error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

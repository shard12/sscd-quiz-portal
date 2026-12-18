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
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed. Use POST." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return json({ ok: false, error: "Edge Function environment secrets are missing." }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) {
      return json({ ok: false, error: "Missing Authorization header." }, 401);
    }

    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: callerData, error: callerErr } = await anonClient.auth.getUser();
    if (callerErr || !callerData?.user) {
      return json({ ok: false, error: "Unauthorized: Invalid or expired session." }, 401);
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerProfile, error: profErr } = await serviceClient
      .from("profiles")
      .select("role, is_active, full_name")
      .eq("id", callerData.user.id)
      .maybeSingle();

    if (profErr || !callerProfile || callerProfile.role !== "admin" || !callerProfile.is_active) {
      return json({ ok: false, error: "Forbidden: Active administrator privileges required." }, 403);
    }

    const body = await req.json();
    const fullName = String(body.full_name ?? "").trim();
    const employeeId = String(body.employee_id ?? "").trim().toUpperCase();
    const department = String(body.department ?? "Computer Science & Engineering").trim();
    const role = body.role === "admin" ? "admin" : "teacher";
    const isActive = body.is_active !== false;
    const password = String(body.password ?? "").trim();

    if (!fullName || !employeeId) {
      return json({ ok: false, error: "Full Name and Employee ID are required." }, 400);
    }
    if (password.length < 6) {
      return json({ ok: false, error: "Initial password must be at least 6 characters." }, 400);
    }

    // Prevent duplicate Employee IDs (case-insensitive)
    const { data: existing } = await serviceClient
      .from("profiles")
      .select("id, employee_id")
      .ilike("employee_id", employeeId)
      .maybeSingle();

    if (existing) {
      return json({ ok: false, error: `Duplicate Employee ID: "${employeeId}" is already registered.` }, 409);
    }

    const internalEmail = employeeIdToInternalEmail(employeeId);

    const { data: created, error: createErr } = await serviceClient.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, employee_id: employeeId, role },
    });

    if (createErr || !created?.user) {
      return json({ ok: false, error: createErr?.message ?? "Failed to create auth user." }, 400);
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
      // Roll back the auth user so we never leave orphan accounts
      await serviceClient.auth.admin.deleteUser(created.user.id);
      return json({ ok: false, error: insertErr.message }, 400);
    }

    await serviceClient.from("audit_logs").insert({
      actor_id: callerData.user.id,
      actor_name: callerProfile.full_name ?? "Admin",
      actor_role: "admin",
      action: "STAFF_ACCOUNT_CREATED",
      entity_type: "profile",
      entity_id: created.user.id,
      details: { full_name: fullName, employee_id: employeeId, role, is_active: isActive },
    });

    return json({
      ok: true,
      id: created.user.id,
      employee_id: employeeId,
      role,
    }, 200);
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

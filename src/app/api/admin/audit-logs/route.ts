import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function getActiveAdmin() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("admin_profiles")
    .select("id, role, is_active")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  return { admin, profile };
}

export async function GET(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian", "operator"].includes(ctx.profile.role)) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses audit log." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const actorType = (searchParams.get("actor_type") || "").trim();
    const search = (searchParams.get("search") || "").trim();
    const limit = Math.min(200, Math.max(10, Number(searchParams.get("limit") || 80)));

    let query = ctx.admin
      .from("audit_logs")
      .select("id, actor_type, actor_id, action, details, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (actorType) {
      query = query.eq("actor_type", actorType);
    }

    if (search) {
      query = query.or(
        `action.ilike.%${search}%,actor_id.ilike.%${search}%,details::text.ilike.%${search}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      logs: data ?? [],
      fetched_at: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
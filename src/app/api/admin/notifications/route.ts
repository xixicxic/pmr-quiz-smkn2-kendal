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
    .select("id, role, is_active, full_name")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  return { admin, profile };
}

const VALID_AUDIENCE = ["all", "waiting", "exam", "specific"];
const VALID_SEVERITY = ["info", "warning", "urgent"];

export async function GET() {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const { admin } = ctx;
    const { data: notifications, error } = await admin
      .from("exam_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const { data: sessions } = await admin
      .from("participant_sessions")
      .select("id, full_name, status")
      .in("status", ["waiting", "exam"])
      .order("created_at", { ascending: false })
      .limit(100);

    return NextResponse.json({
      ok: true,
      notifications: notifications ?? [],
      active_sessions: sessions ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian", "operator"].includes(ctx.profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Peran Anda tidak dapat mengirim notifikasi." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const title = String(body.title || "").trim();
    const message = String(body.message || "").trim();
    const audience = VALID_AUDIENCE.includes(String(body.audience))
      ? String(body.audience)
      : "all";
    const severity = VALID_SEVERITY.includes(String(body.severity))
      ? String(body.severity)
      : "info";
    const targetSessionId = String(body.target_session_id || "").trim() || null;

    if (!title || !message) {
      return NextResponse.json(
        { ok: false, error: "Judul dan isi pesan notifikasi wajib diisi." },
        { status: 400 }
      );
    }

    if (audience === "specific" && !targetSessionId) {
      return NextResponse.json(
        { ok: false, error: "Pilih peserta tujuan untuk audiens 'specific'." },
        { status: 400 }
      );
    }

    const { data: created, error } = await ctx.admin
      .from("exam_notifications")
      .insert({
        title,
        message,
        audience,
        severity,
        target_session_id: audience === "specific" ? targetSessionId : null,
        is_active: true,
        created_by: ctx.profile.id,
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json(
        { ok: false, error: error?.message || "Gagal membuat notifikasi." },
        { status: 500 }
      );
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "CREATE_NOTIFICATION",
      details: {
        notification_id: created.id,
        audience,
        severity,
        target_session_id: created.target_session_id,
      },
    });

    return NextResponse.json({ ok: true, notification: created });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian", "operator"].includes(ctx.profile.role)) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki izin." }, { status: 403 });
    }

    const body = await request.json();
    const id = String(body.id || "").trim();
    const isActive = Boolean(body.is_active);

    if (!id) {
      return NextResponse.json({ ok: false, error: "ID notifikasi wajib diisi." }, { status: 400 });
    }

    const { data: updated, error } = await ctx.admin
      .from("exam_notifications")
      .update({ is_active: isActive })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { ok: false, error: error?.message || "Gagal memperbarui notifikasi." },
        { status: 500 }
      );
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: isActive ? "ACTIVATE_NOTIFICATION" : "DEACTIVATE_NOTIFICATION",
      details: { notification_id: id },
    });

    return NextResponse.json({ ok: true, notification: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian"].includes(ctx.profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Hanya Super Admin / Admin Ujian yang dapat menghapus notifikasi." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id) {
      return NextResponse.json({ ok: false, error: "ID notifikasi wajib diisi." }, { status: 400 });
    }

    const { error } = await ctx.admin.from("exam_notifications").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "DELETE_NOTIFICATION",
      details: { notification_id: id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
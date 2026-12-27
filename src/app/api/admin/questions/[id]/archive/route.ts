import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("admin_profiles")
      .select("id, role, is_active")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.is_active) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses." }, { status: 401 });
    }

    const { data: existing, error: getError } = await admin
      .from("questions")
      .select("id, status")
      .eq("id", params.id)
      .single();

    if (getError || !existing) {
      return NextResponse.json({ ok: false, error: "Soal tidak ditemukan." }, { status: 404 });
    }

    const nextStatus = existing.status === "archived" ? "active" : "archived";

    const { data: updated, error: updateError } = await admin
      .from("questions")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", params.id)
      .select("*")
      .single();

    if (updateError || !updated) {
      return NextResponse.json(
        { ok: false, error: updateError?.message || "Gagal mengubah status arsip." },
        { status: 500 }
      );
    }

    await admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: profile.id,
      action: nextStatus === "archived" ? "ARCHIVE_QUESTION" : "RESTORE_QUESTION",
      details: { question_id: updated.id },
    });

    return NextResponse.json({ ok: true, question: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
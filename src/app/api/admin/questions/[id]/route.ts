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

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const { data: question, error } = await ctx.admin
      .from("questions")
      .select("*")
      .eq("id", params.id)
      .single();

    if (error || !question) {
      return NextResponse.json({ ok: false, error: "Soal tidak ditemukan." }, { status: 404 });
    }

    const { data: versions } = await ctx.admin
      .from("question_versions")
      .select("id, question_id, version, snapshot, changed_by, change_note, created_at")
      .eq("question_id", params.id)
      .order("version", { ascending: false });

    return NextResponse.json({
      ok: true,
      question,
      versions: versions ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian", "pemeriksa"].includes(ctx.profile.role)) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki izin mengubah soal." }, { status: 403 });
    }

    const { data: existing, error: getError } = await ctx.admin
      .from("questions")
      .select("*")
      .eq("id", params.id)
      .single();

    if (getError || !existing) {
      return NextResponse.json({ ok: false, error: "Soal tidak ditemukan." }, { status: 404 });
    }

    const body = await request.json();
    const nextVersion = (existing.version || 1) + 1;

    const updatedPayload = {
      type: body.type ?? existing.type,
      category: body.category !== undefined ? String(body.category).trim() : existing.category,
      difficulty: body.difficulty ?? existing.difficulty,
      question_text: body.question_text !== undefined ? String(body.question_text).trim() : existing.question_text,
      case_context: body.case_context !== undefined ? String(body.case_context).trim() || null : existing.case_context,
      media_type: body.media_type !== undefined ? body.media_type : existing.media_type,
      media_url: body.media_url !== undefined ? String(body.media_url).trim() || null : existing.media_url,
      options: Array.isArray(body.options) ? body.options : existing.options,
      answer_data: body.answer_data && typeof body.answer_data === "object" ? body.answer_data : existing.answer_data,
      explanation: body.explanation !== undefined ? String(body.explanation).trim() || null : existing.explanation,
      default_points: body.default_points !== undefined ? Math.max(1, Number(body.default_points)) : existing.default_points,
      status: body.status ?? existing.status,
      version: nextVersion,
      updated_at: new Date().toISOString(),
    };

    const { data: updated, error: updateError } = await ctx.admin
      .from("questions")
      .update(updatedPayload)
      .eq("id", params.id)
      .select("*")
      .single();

    if (updateError || !updated) {
      return NextResponse.json(
        { ok: false, error: updateError?.message || "Gagal memperbarui soal." },
        { status: 500 }
      );
    }

    await ctx.admin.from("question_versions").insert({
      question_id: updated.id,
      version: nextVersion,
      snapshot: updated,
      changed_by: ctx.profile.id,
      change_note: String(body.change_note || `Pembaruan versi ${nextVersion}`),
    });

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "UPDATE_QUESTION",
      details: { question_id: updated.id, version: nextVersion },
    });

    return NextResponse.json({ ok: true, question: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian"].includes(ctx.profile.role)) {
      return NextResponse.json({ ok: false, error: "Hanya Super Admin / Admin Ujian yang boleh menghapus soal." }, { status: 403 });
    }

    const { error } = await ctx.admin.from("questions").delete().eq("id", params.id);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "DELETE_QUESTION",
      details: { question_id: params.id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
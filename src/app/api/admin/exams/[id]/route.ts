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

const VALID_NAV = ["free", "sequential"];
const VALID_PUB = ["immediate", "after_exam", "manual"];
const VALID_STATUS = ["draft", "scheduled", "active", "archived"];
const VALID_DIFFICULTY = ["mudah", "sedang", "sulit"];

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const { data: exam, error } = await ctx.admin
      .from("exams")
      .select("*")
      .eq("id", params.id)
      .single();

    if (error || !exam) {
      return NextResponse.json({ ok: false, error: "Paket ujian tidak ditemukan." }, { status: 404 });
    }

    const { data: examQuestions, error: eqError } = await ctx.admin
      .from("exam_questions")
      .select("*")
      .eq("exam_id", params.id)
      .order("sort_order", { ascending: true });

    if (eqError) {
      return NextResponse.json({ ok: false, error: eqError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      exam: {
        ...exam,
        filter_types: Array.isArray(exam.filter_types) ? exam.filter_types : [],
      },
      exam_questions: examQuestions ?? [],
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

    if (!["super_admin", "admin_ujian"].includes(ctx.profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Hanya Super Admin / Admin Ujian yang dapat mengubah paket ujian." },
        { status: 403 }
      );
    }

    const { data: existing, error: getError } = await ctx.admin
      .from("exams")
      .select("*")
      .eq("id", params.id)
      .single();

    if (getError || !existing) {
      return NextResponse.json({ ok: false, error: "Paket ujian tidak ditemukan." }, { status: 404 });
    }

    const body = await request.json();

    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!title) {
      return NextResponse.json({ ok: false, error: "Judul paket ujian tidak boleh kosong." }, { status: 400 });
    }

    const durationMinutes =
      body.duration_minutes !== undefined
        ? Math.max(1, Number(body.duration_minutes))
        : existing.duration_minutes;

    const targetQuestionCount =
      body.target_question_count !== undefined
        ? Math.max(1, Number(body.target_question_count))
        : existing.target_question_count;

    const defaultPoints =
      body.default_points !== undefined
        ? Math.max(1, Number(body.default_points))
        : existing.default_points;

    const shuffleQuestions =
      body.shuffle_questions !== undefined
        ? Boolean(body.shuffle_questions)
        : existing.shuffle_questions;

    const shuffleOptions =
      body.shuffle_options !== undefined
        ? Boolean(body.shuffle_options)
        : existing.shuffle_options;

    const navigationMode =
      body.navigation_mode !== undefined && VALID_NAV.includes(String(body.navigation_mode))
        ? String(body.navigation_mode)
        : existing.navigation_mode;

    const resultPublication =
      body.result_publication !== undefined &&
      VALID_PUB.includes(String(body.result_publication))
        ? String(body.result_publication)
        : existing.result_publication;

    const status =
      body.status !== undefined && VALID_STATUS.includes(String(body.status))
        ? String(body.status)
        : existing.status;

    const filterCategory =
      body.filter_category !== undefined
        ? String(body.filter_category).trim() || null
        : existing.filter_category;

    const filterDifficulty =
      body.filter_difficulty !== undefined
        ? VALID_DIFFICULTY.includes(String(body.filter_difficulty))
          ? String(body.filter_difficulty)
          : null
        : existing.filter_difficulty;

    const filterTypes =
      body.filter_types !== undefined && Array.isArray(body.filter_types)
        ? body.filter_types
        : existing.filter_types;

    const scheduleStartAt =
      body.schedule_start_at !== undefined
        ? body.schedule_start_at
          ? new Date(body.schedule_start_at).toISOString()
          : null
        : existing.schedule_start_at;

    const scheduleEndAt =
      body.schedule_end_at !== undefined
        ? body.schedule_end_at
          ? new Date(body.schedule_end_at).toISOString()
          : null
        : existing.schedule_end_at;

    const { data: updatedExam, error: updateError } = await ctx.admin
      .from("exams")
      .update({
        title,
        description:
          body.description !== undefined
            ? String(body.description || "").trim() || null
            : existing.description,
        duration_minutes: durationMinutes,
        target_question_count: targetQuestionCount,
        default_points: defaultPoints,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        navigation_mode: navigationMode,
        filter_category: filterCategory,
        filter_difficulty: filterDifficulty,
        filter_types: filterTypes,
        schedule_start_at: scheduleStartAt,
        schedule_end_at: scheduleEndAt,
        result_publication: resultPublication,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id)
      .select("*")
      .single();

    if (updateError || !updatedExam) {
      return NextResponse.json(
        { ok: false, error: updateError?.message || "Gagal memperbarui paket ujian." },
        { status: 500 }
      );
    }

    // Sinkronkan daftar soal jika dikirim
    if (Array.isArray(body.questions)) {
      const incoming: { question_id: string; custom_points?: number | null; sort_order?: number }[] =
        body.questions;

      const { data: existingEq } = await ctx.admin
        .from("exam_questions")
        .select("id, question_id")
        .eq("exam_id", params.id);

      const existingMap = new Map<string, string>();
      for (const row of existingEq ?? []) {
        existingMap.set(row.question_id, row.id);
      }

      const incomingIds = new Set(incoming.map((q) => q.question_id));

      // Hapus yang tidak lagi dipilih
      const toRemoveIds = (existingEq ?? [])
        .filter((row) => !incomingIds.has(row.question_id))
        .map((row) => row.id);

      if (toRemoveIds.length > 0) {
        await ctx.admin.from("exam_questions").delete().in("id", toRemoveIds);
      }

      // Update yang sudah ada, insert yang baru
      for (let idx = 0; idx < incoming.length; idx++) {
        const item = incoming[idx];
        const customPoints =
          item.custom_points !== undefined && item.custom_points !== null
            ? Math.max(1, Number(item.custom_points))
            : null;
        const sortOrder = Number(item.sort_order || idx + 1);
        const existingRowId = existingMap.get(item.question_id);

        if (existingRowId) {
          await ctx.admin
            .from("exam_questions")
            .update({ custom_points: customPoints, sort_order: sortOrder })
            .eq("id", existingRowId);
        } else {
          await ctx.admin.from("exam_questions").insert({
            exam_id: params.id,
            question_id: item.question_id,
            custom_points: customPoints,
            sort_order: sortOrder,
          });
        }
      }
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "UPDATE_EXAM_PACKAGE",
      details: {
        exam_id: updatedExam.id,
        title: updatedExam.title,
        status: updatedExam.status,
      },
    });

    return NextResponse.json({ ok: true, exam: updatedExam });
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
      return NextResponse.json(
        { ok: false, error: "Hanya Super Admin / Admin Ujian yang boleh menghapus paket ujian." },
        { status: 403 }
      );
    }

    const { error } = await ctx.admin.from("exams").delete().eq("id", params.id);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "DELETE_EXAM_PACKAGE",
      details: { exam_id: params.id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
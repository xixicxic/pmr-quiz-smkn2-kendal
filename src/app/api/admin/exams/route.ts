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

export async function GET() {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const { admin } = ctx;
    const { data: exams, error } = await admin
      .from("exams")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const examList = exams ?? [];
    if (examList.length === 0) {
      return NextResponse.json({ ok: true, exams: [] });
    }

    const examIds = examList.map((e) => e.id);
    const { data: eqRows, error: eqError } = await admin
      .from("exam_questions")
      .select("exam_id, custom_points, question_id")
      .in("exam_id", examIds);

    if (eqError) {
      return NextResponse.json({ ok: false, error: eqError.message }, { status: 500 });
    }

    const grouped = new Map<string, { count: number; customPointsSum: number; customCount: number }>();
    for (const row of eqRows ?? []) {
      const current = grouped.get(row.exam_id) || {
        count: 0,
        customPointsSum: 0,
        customCount: 0,
      };
      current.count += 1;
      if (typeof row.custom_points === "number") {
        current.customPointsSum += row.custom_points;
        current.customCount += 1;
      }
      grouped.set(row.exam_id, current);
    }

    const enriched = examList.map((exam) => {
      const stat = grouped.get(exam.id) || {
        count: 0,
        customPointsSum: 0,
        customCount: 0,
      };
      const uncustomCount = stat.count - stat.customCount;
      const totalPointsEstimate =
        stat.customPointsSum + uncustomCount * Number(exam.default_points || 10);

      return {
        ...exam,
        filter_types: Array.isArray(exam.filter_types) ? exam.filter_types : [],
        selected_question_count: stat.count,
        total_points_estimate: totalPointsEstimate,
      };
    });

    return NextResponse.json({ ok: true, exams: enriched });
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

    if (!["super_admin", "admin_ujian"].includes(ctx.profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Hanya Super Admin / Admin Ujian yang dapat membuat paket ujian." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json({ ok: false, error: "Judul paket ujian wajib diisi." }, { status: 400 });
    }

    const durationMinutes = Math.max(1, Number(body.duration_minutes || 30));
    const targetQuestionCount = Math.max(1, Number(body.target_question_count || 10));
    const defaultPoints = Math.max(1, Number(body.default_points || 10));
    const shuffleQuestions = Boolean(body.shuffle_questions);
    const shuffleOptions = Boolean(body.shuffle_options);

    const navigationMode = VALID_NAV.includes(String(body.navigation_mode))
      ? String(body.navigation_mode)
      : "free";

    const resultPublication = VALID_PUB.includes(String(body.result_publication))
      ? String(body.result_publication)
      : "manual";

    const status = VALID_STATUS.includes(String(body.status))
      ? String(body.status)
      : "draft";

    const filterCategory = String(body.filter_category || "").trim() || null;
    const filterDifficultyRaw = String(body.filter_difficulty || "").trim();
    const filterDifficulty = VALID_DIFFICULTY.includes(filterDifficultyRaw)
      ? filterDifficultyRaw
      : null;
    const filterTypes = Array.isArray(body.filter_types) ? body.filter_types : [];

    const scheduleStartAt = body.schedule_start_at
      ? new Date(body.schedule_start_at).toISOString()
      : null;
    const scheduleEndAt = body.schedule_end_at
      ? new Date(body.schedule_end_at).toISOString()
      : null;

    const { data: createdExam, error: examError } = await ctx.admin
      .from("exams")
      .insert({
        title,
        description: String(body.description || "").trim() || null,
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
        created_by: ctx.profile.id,
      })
      .select("*")
      .single();

    if (examError || !createdExam) {
      return NextResponse.json(
        { ok: false, error: examError?.message || "Gagal membuat paket ujian." },
        { status: 500 }
      );
    }

    // Simpan soal terpilih jika dikirim
    const incomingQuestions: { question_id: string; custom_points?: number | null; sort_order?: number }[] =
      Array.isArray(body.questions) ? body.questions : [];

    if (incomingQuestions.length > 0) {
      const rowsToInsert = incomingQuestions.map((q, idx) => ({
        exam_id: createdExam.id,
        question_id: q.question_id,
        custom_points:
          q.custom_points !== undefined && q.custom_points !== null
            ? Math.max(1, Number(q.custom_points))
            : null,
        sort_order: Number(q.sort_order || idx + 1),
      }));

      const { error: eqInsertError } = await ctx.admin
        .from("exam_questions")
        .insert(rowsToInsert);

      if (eqInsertError) {
        await ctx.admin.from("exams").delete().eq("id", createdExam.id);
        return NextResponse.json(
          { ok: false, error: `Gagal menyimpan soal ke paket ujian: ${eqInsertError.message}` },
          { status: 500 }
        );
      }
    }

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "CREATE_EXAM_PACKAGE",
      details: {
        exam_id: createdExam.id,
        title: createdExam.title,
        question_count: incomingQuestions.length,
        status: createdExam.status,
      },
    });

    return NextResponse.json({ ok: true, exam: createdExam });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finalizeParticipantSession } from "@/lib/exam/grade";
import { ensureSessionExamStarted } from "@/lib/exam/startSession";

export async function GET(request: Request) {
  try {
    const token = (request.headers.get("x-participant-token") || "").trim();
    if (!token) {
      return NextResponse.json({ ok: false, error: "Token sesi tidak ada." }, { status: 401 });
    }

    const admin = createAdminClient();

    const { data: sessionRow, error: sessionError } = await admin
      .from("participant_sessions")
      .select("*")
      .eq("session_token", token)
      .single();

    if (sessionError || !sessionRow) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 401 });
    }

    let session = sessionRow;

    // Jika masih waiting tetapi admin sudah mulai, transisikan dulu
    if (session.status === "waiting") {
      const { data: settingsCheck } = await admin
        .from("system_settings")
        .select("exam_status, active_exam_id")
        .eq("id", 1)
        .single();

      if (settingsCheck?.exam_status === "running" && settingsCheck.active_exam_id) {
        session = await ensureSessionExamStarted(String(session.id));
      }
    }

    const { data: settings } = await admin
      .from("system_settings")
      .select("exam_status, active_exam_id, exam_started_at")
      .eq("id", 1)
      .single();

    const examId =
      (session.exam_id as string | null) ||
      (settings?.active_exam_id as string | null);

    let examData: Record<string, unknown> | null = null;
    if (examId) {
      const { data } = await admin.from("exams").select("*").eq("id", examId).single();
      examData = data || null;
    }

    const examSummary = examData
      ? {
          id: String(examData.id),
          title: String(examData.title),
          duration_minutes: Number(examData.duration_minutes || 30),
          navigation_mode:
            examData.navigation_mode === "sequential" ? "sequential" : "free",
          result_publication:
            examData.result_publication === "immediate"
              ? "immediate"
              : examData.result_publication === "after_exam"
              ? "after_exam"
              : "manual",
        }
      : null;

    let deadlineMs: number | null = null;
    if (settings?.exam_started_at && examSummary) {
      deadlineMs =
        new Date(settings.exam_started_at).getTime() +
        Number(examSummary.duration_minutes) * 60000;
    }

    if (session.status === "finished") {
      return NextResponse.json({
        ok: true,
        finished: true,
        server_now: new Date().toISOString(),
        deadline_at: deadlineMs ? new Date(deadlineMs).toISOString() : null,
        remaining_seconds: 0,
        exam: examSummary,
        session: {
          id: session.id,
          full_name: session.full_name,
          identity_mode: session.identity_mode,
          class_name: session.class_name,
          school_name: session.school_name,
          status: session.status,
          exam_id: session.exam_id,
          warning_count: Number(session.warning_count || 0),
          last_warning: session.last_warning || null,
          started_at: session.started_at || null,
          finished_at: session.finished_at || null,
          total_score: Number(session.total_score || 0),
          max_score: Number(session.max_score || 0),
          grading_status: session.grading_status || "pending",
        },
        questions: [],
        answers: [],
      });
    }

    if (session.status === "waiting") {
      return NextResponse.json({
        ok: true,
        waiting: true,
        server_now: new Date().toISOString(),
        exam: examSummary,
        session: {
          id: session.id,
          full_name: session.full_name,
          identity_mode: session.identity_mode,
          class_name: session.class_name,
          school_name: session.school_name,
          status: session.status,
          exam_id: session.exam_id,
          warning_count: Number(session.warning_count || 0),
          last_warning: session.last_warning || null,
          started_at: session.started_at || null,
          finished_at: session.finished_at || null,
        },
        questions: [],
        answers: [],
      });
    }

    // Jika waktu sudah habis melewati batas, kunci sekarang
    if (deadlineMs !== null && Date.now() > deadlineMs + 500) {
      await finalizeParticipantSession(String(session.id), "TIME_EXPIRED");
      const { data: refreshed } = await admin
        .from("participant_sessions")
        .select("*")
        .eq("id", session.id)
        .single();
      if (refreshed) session = refreshed;

      return NextResponse.json({
        ok: true,
        finished: true,
        server_now: new Date().toISOString(),
        deadline_at: new Date(deadlineMs).toISOString(),
        remaining_seconds: 0,
        exam: examSummary,
        session: {
          id: session.id,
          full_name: session.full_name,
          identity_mode: session.identity_mode,
          class_name: session.class_name,
          school_name: session.school_name,
          status: session.status,
          exam_id: session.exam_id,
          warning_count: Number(session.warning_count || 0),
          last_warning: session.last_warning || null,
          started_at: session.started_at || null,
          finished_at: session.finished_at || null,
          total_score: Number(session.total_score || 0),
          max_score: Number(session.max_score || 0),
          grading_status: session.grading_status || "pending",
        },
        questions: [],
        answers: [],
      });
    }

    // Ambil daftar soal yang sudah diacak untuk sesi ini
    const { data: psqRows, error: psqError } = await admin
      .from("participant_session_questions")
      .select("question_id, sort_order, option_order, max_points")
      .eq("session_id", session.id)
      .order("sort_order", { ascending: true });

    if (psqError) {
      return NextResponse.json({ ok: false, error: psqError.message }, { status: 500 });
    }

    const questionIds = (psqRows ?? []).map((r) => String(r.question_id));
    const { data: qRows } = questionIds.length
      ? await admin.from("questions").select("*").in("id", questionIds)
      : { data: [] };

    const qMap = new Map<string, Record<string, unknown>>();
    for (const q of qRows ?? []) {
      const rec = q as Record<string, unknown>;
      qMap.set(String(rec.id), rec);
    }

    const sanitizedQuestions = (psqRows ?? [])
      .map((psq) => {
        const q = qMap.get(String(psq.question_id));
        if (!q) return null;

        const rawOpts = Array.isArray(q.options)
          ? (q.options as { key: string; text: string }[])
          : [];
        const optMap = new Map<string, string>();
        for (const opt of rawOpts) {
          optMap.set(String(opt.key), String(opt.text));
        }

        const optionOrder = Array.isArray(psq.option_order)
          ? (psq.option_order as unknown[]).map((k) => String(k))
          : [];

        const orderedKeys =
          optionOrder.length > 0
            ? optionOrder
            : rawOpts.map((o) => String(o.key));

        // Hanya kirim key & text, TIDAK mengirim is_correct
        const sanitizedOptions = orderedKeys
          .filter((k) => optMap.has(k))
          .map((k) => ({
            key: k,
            text: optMap.get(k) || "",
          }));

        const qAnswerData =
          q.answer_data && typeof q.answer_data === "object"
            ? (q.answer_data as Record<string, unknown>)
            : {};

        return {
          id: String(q.id),
          sort_order: Number(psq.sort_order || 1),
          type: String(q.type),
          category: String(q.category || "Umum"),
          difficulty: String(q.difficulty || "sedang"),
          question_text: String(q.question_text || ""),
          case_context: q.case_context ? String(q.case_context) : null,
          media_type: q.media_type
            ? (String(q.media_type) as "image" | "video" | "audio")
            : null,
          media_url: q.media_url ? String(q.media_url) : null,
          max_points: Number(psq.max_points || 10),
          answer_format:
            typeof qAnswerData.answer_format === "string"
              ? qAnswerData.answer_format
              : null,
          options: sanitizedOptions,
        };
      })
      .filter(Boolean);

    const { data: savedAnswers } = await admin
      .from("participant_answers")
      .select("question_id, answer_data")
      .eq("session_id", session.id);

    const remainingSeconds =
      deadlineMs !== null
        ? Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
        : null;

    return NextResponse.json({
      ok: true,
      server_now: new Date().toISOString(),
      deadline_at: deadlineMs ? new Date(deadlineMs).toISOString() : null,
      remaining_seconds: remainingSeconds,
      exam: examSummary,
      session: {
        id: session.id,
        full_name: session.full_name,
        identity_mode: session.identity_mode,
        class_name: session.class_name,
        school_name: session.school_name,
        status: session.status,
        exam_id: session.exam_id,
        warning_count: Number(session.warning_count || 0),
        last_warning: session.last_warning || null,
        started_at: session.started_at || null,
        finished_at: session.finished_at || null,
      },
      questions: sanitizedQuestions,
      answers: (savedAnswers ?? []).map((a) => ({
        question_id: String(a.question_id),
        answer_data:
          a.answer_data && typeof a.answer_data === "object"
            ? (a.answer_data as Record<string, unknown>)
            : {},
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
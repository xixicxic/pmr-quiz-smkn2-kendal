import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finalizeParticipantSession } from "@/lib/exam/grade";

export async function POST(request: Request) {
  try {
    const token = (request.headers.get("x-participant-token") || "").trim();
    if (!token) {
      return NextResponse.json({ ok: false, error: "Token sesi tidak ada." }, { status: 401 });
    }

    const body = await request.json();
    const questionId = String(body.question_id || "").trim();
    const rawAnswer = body.answer_data;

    if (!questionId || !rawAnswer || typeof rawAnswer !== "object") {
      return NextResponse.json({ ok: false, error: "Data jawaban tidak valid." }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data: session, error: sessionError } = await admin
      .from("participant_sessions")
      .select("*")
      .eq("session_token", token)
      .single();

    if (sessionError || !session) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 401 });
    }

    if (session.status === "finished") {
      return NextResponse.json(
        { ok: false, locked: true, error: "Ujian sudah dikumpulkan. Jawaban tidak dapat diubah." },
        { status: 409 }
      );
    }

    if (session.status !== "exam") {
      return NextResponse.json(
        { ok: false, error: "Ujian belum dimulai atau belum aktif." },
        { status: 400 }
      );
    }

    // Cek batas waktu server
    const { data: settings } = await admin
      .from("system_settings")
      .select("exam_started_at, active_exam_id, exam_status")
      .eq("id", 1)
      .single();

    if (settings?.exam_status === "ended") {
      await finalizeParticipantSession(String(session.id), "ADMIN_ENDED_EXAM");
      return NextResponse.json(
        { ok: false, locked: true, error: "Ujian telah dihentikan oleh Admin." },
        { status: 409 }
      );
    }

    const examId = (session.exam_id as string | null) || settings?.active_exam_id;
    if (settings?.exam_started_at && examId) {
      const { data: exam } = await admin
        .from("exams")
        .select("duration_minutes")
        .eq("id", examId)
        .single();

      if (exam) {
        const deadlineMs =
          new Date(settings.exam_started_at).getTime() +
          Number(exam.duration_minutes || 30) * 60000;

        if (Date.now() > deadlineMs + 500) {
          await finalizeParticipantSession(String(session.id), "TIME_EXPIRED");
          return NextResponse.json(
            { ok: false, locked: true, error: "Waktu ujian telah habis." },
            { status: 409 }
          );
        }
      }
    }

    // Pastikan soal milik sesi ini
    const { data: psq } = await admin
      .from("participant_session_questions")
      .select("question_id, max_points")
      .eq("session_id", session.id)
      .eq("question_id", questionId)
      .single();

    if (!psq) {
      return NextResponse.json(
        { ok: false, error: "Soal tidak terdaftar pada sesi peserta ini." },
        { status: 404 }
      );
    }

    const { data: question } = await admin
      .from("questions")
      .select("type")
      .eq("id", questionId)
      .single();

    if (!question) {
      return NextResponse.json({ ok: false, error: "Soal tidak ditemukan." }, { status: 404 });
    }

    // Bersihkan payload agar hanya menyimpan bentuk data yang diharapkan
    let cleanAnswer: Record<string, unknown> = {};
    const qType = String(question.type);

    if (
      ["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(
        qType
      )
    ) {
      const keys = Array.isArray(rawAnswer.selected_keys)
        ? (rawAnswer.selected_keys as unknown[])
            .map((k) => String(k).trim().toUpperCase())
            .filter(Boolean)
        : [];
      cleanAnswer = { selected_keys: qType === "multiple_choice_complex" ? keys : keys.slice(0, 1) };
    } else if (qType === "true_false") {
      cleanAnswer = {
        boolean_value:
          typeof rawAnswer.boolean_value === "boolean" ? rawAnswer.boolean_value : null,
      };
    } else {
      cleanAnswer = {
        text_value:
          typeof rawAnswer.text_value === "string" ? rawAnswer.text_value : "",
      };
    }

    const nowIso = new Date().toISOString();
    const needsManual =
      (qType === "essay" || qType === "case_study") &&
      typeof cleanAnswer.text_value === "string" &&
      String(cleanAnswer.text_value).trim() !== "";

    const { error: upsertError } = await admin
      .from("participant_answers")
      .upsert(
        {
          session_id: session.id,
          exam_id: examId || null,
          question_id: questionId,
          answer_data: cleanAnswer,
          max_points: Number(psq.max_points || 10),
          needs_manual_grading: needsManual,
          updated_at: nowIso,
        },
        { onConflict: "session_id,question_id" }
      );

    if (upsertError) {
      return NextResponse.json({ ok: false, error: upsertError.message }, { status: 500 });
    }

    await admin
      .from("participant_sessions")
      .update({ last_seen_at: nowIso })
      .eq("id", session.id);

    let remainingSeconds: number | null = null;
    if (settings?.exam_started_at && examId) {
      const { data: exam } = await admin
        .from("exams")
        .select("duration_minutes")
        .eq("id", examId)
        .single();
      if (exam) {
        const deadlineMs =
          new Date(settings.exam_started_at).getTime() +
          Number(exam.duration_minutes || 30) * 60000;
        remainingSeconds = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      }
    }

    return NextResponse.json({
      ok: true,
      saved_at: nowIso,
      remaining_seconds: remainingSeconds,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
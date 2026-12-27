import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finalizeParticipantSession } from "@/lib/exam/grade";

export async function POST(request: Request) {
  try {
    const token = (request.headers.get("x-participant-token") || "").trim();
    if (!token) {
      return NextResponse.json({ ok: false, error: "Token sesi tidak ada." }, { status: 401 });
    }

    let reason = "PARTICIPANT_SUBMIT";
    try {
      const body = await request.json();
      if (body && body.reason === "TIME_EXPIRED") {
        reason = "TIME_EXPIRED";
      }
    } catch {
      // body opsional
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

    const { data: settings } = await admin
      .from("system_settings")
      .select("exam_status, active_exam_id, exam_started_at")
      .eq("id", 1)
      .single();

    const examId = (session.exam_id as string | null) || settings?.active_exam_id;
    let resultPublication: "immediate" | "after_exam" | "manual" = "manual";

    if (examId) {
      const { data: exam } = await admin
        .from("exams")
        .select("duration_minutes, result_publication")
        .eq("id", examId)
        .single();

      if (exam) {
        resultPublication =
          exam.result_publication === "immediate"
            ? "immediate"
            : exam.result_publication === "after_exam"
            ? "after_exam"
            : "manual";

        if (settings?.exam_started_at) {
          const deadlineMs =
            new Date(settings.exam_started_at).getTime() +
            Number(exam.duration_minutes || 30) * 60000;
          if (Date.now() > deadlineMs + 500) {
            reason = "TIME_EXPIRED";
          }
        }
      }
    }

    if (settings?.exam_status === "ended") {
      reason = "ADMIN_ENDED_EXAM";
    }

    if (session.status !== "finished") {
      if (session.status === "waiting" && settings?.exam_status !== "ended") {
        return NextResponse.json(
          { ok: false, error: "Ujian belum dimulai." },
          { status: 400 }
        );
      }

      await finalizeParticipantSession(String(session.id), reason);
    }

    const { data: refreshed } = await admin
      .from("participant_sessions")
      .select("*")
      .eq("id", session.id)
      .single();

    const finalSession = refreshed || session;

    return NextResponse.json({
      ok: true,
      result_publication: resultPublication,
      server_now: new Date().toISOString(),
      session: {
        id: finalSession.id,
        full_name: finalSession.full_name,
        identity_mode: finalSession.identity_mode,
        class_name: finalSession.class_name,
        school_name: finalSession.school_name,
        status: finalSession.status,
        exam_id: finalSession.exam_id,
        total_score: Number(finalSession.total_score || 0),
        max_score: Number(finalSession.max_score || 0),
        grading_status: finalSession.grading_status || "pending",
        warning_count: Number(finalSession.warning_count || 0),
        last_warning: finalSession.last_warning || null,
        started_at: finalSession.started_at || null,
        finished_at: finalSession.finished_at || null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
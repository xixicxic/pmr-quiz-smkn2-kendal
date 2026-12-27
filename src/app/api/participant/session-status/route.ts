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

    const { data: session, error: sessionError } = await admin
      .from("participant_sessions")
      .select("*")
      .eq("session_token", token)
      .single();

    if (sessionError || !session) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 401 });
    }

    let latestSession = session;
    const nowIso = new Date().toISOString();

    if (latestSession.status === "waiting" || latestSession.status === "exam") {
      await admin
        .from("participant_sessions")
        .update({ last_seen_at: nowIso })
        .eq("id", latestSession.id);
    }

    const { data: settings } = await admin
      .from("system_settings")
      .select("exam_status, active_exam_id, exam_started_at, exam_ended_at")
      .eq("id", 1)
      .single();

    let startWarning: string | null = null;
    let examEndedBeforeStart = false;

    // Jika admin sudah mulai ujian dan peserta masih menunggu -> pindahkan ke exam
    if (
      latestSession.status === "waiting" &&
      settings?.exam_status === "running" &&
      settings.active_exam_id
    ) {
      try {
        latestSession = await ensureSessionExamStarted(String(latestSession.id));
      } catch (err) {
        startWarning =
          err instanceof Error
            ? err.message
            : "Gagal menyiapkan soal ujian untuk sesi ini.";
      }
    } else if (
      latestSession.status === "waiting" &&
      settings?.exam_status === "ended"
    ) {
      // Jangan paksa selesai jika peserta masih di ruang tunggu
      examEndedBeforeStart = true;
    }

    let activeExam: {
      id: string;
      title: string;
      duration_minutes: number;
      navigation_mode: "free" | "sequential";
      result_publication: "immediate" | "after_exam" | "manual";
    } | null = null;

    if (settings?.active_exam_id) {
      const { data: examData } = await admin
        .from("exams")
        .select("id, title, duration_minutes, navigation_mode, result_publication")
        .eq("id", settings.active_exam_id)
        .single();

      if (examData) {
        activeExam = {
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
        };
      }
    }

    let deadlineMs: number | null = null;
    if (settings?.exam_started_at && activeExam) {
      deadlineMs =
        new Date(settings.exam_started_at).getTime() +
        Number(activeExam.duration_minutes) * 60000;
    }

    if (latestSession.status === "exam") {
      if (settings?.exam_status === "ended") {
        try {
          await finalizeParticipantSession(String(latestSession.id), "ADMIN_ENDED_EXAM");
        } catch {
          // lanjut
        }
        const { data: refreshed } = await admin
          .from("participant_sessions")
          .select("*")
          .eq("id", latestSession.id)
          .single();
        if (refreshed) latestSession = refreshed;
      } else if (deadlineMs !== null && Date.now() > deadlineMs + 500) {
        try {
          await finalizeParticipantSession(String(latestSession.id), "TIME_EXPIRED");
        } catch {
          // lanjut
        }
        const { data: refreshed } = await admin
          .from("participant_sessions")
          .select("*")
          .eq("id", latestSession.id)
          .single();
        if (refreshed) latestSession = refreshed;
      }
    }

    const remainingSeconds =
      deadlineMs !== null &&
      (latestSession.status === "exam" || settings?.exam_status === "running")
        ? Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
        : null;

    return NextResponse.json({
      ok: true,
      server_now: new Date().toISOString(),
      session: {
        id: latestSession.id,
        full_name: latestSession.full_name,
        identity_mode: latestSession.identity_mode,
        class_name: latestSession.class_name,
        school_name: latestSession.school_name,
        status: latestSession.status,
        exam_id: latestSession.exam_id,
        total_score: Number(latestSession.total_score || 0),
        max_score: Number(latestSession.max_score || 0),
        grading_status: latestSession.grading_status || "pending",
        warning_count: Number(latestSession.warning_count || 0),
        last_warning: latestSession.last_warning || null,
        started_at: latestSession.started_at || null,
        finished_at: latestSession.finished_at || null,
      },
      exam_status: settings?.exam_status || "idle",
      active_exam: activeExam,
      exam_started_at: settings?.exam_started_at || null,
      deadline_at: deadlineMs ? new Date(deadlineMs).toISOString() : null,
      remaining_seconds: remainingSeconds,
      start_warning: startWarning,
      exam_ended_before_start: examEndedBeforeStart,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
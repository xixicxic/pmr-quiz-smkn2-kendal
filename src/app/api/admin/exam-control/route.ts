import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finalizeParticipantSession } from "@/lib/exam/grade";
import { ensureSessionExamStarted } from "@/lib/exam/startSession";

async function getAdmin(allowedRoles: string[]) {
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
  if (!allowedRoles.includes(profile.role)) return null;

  return { admin, profile };
}

function hasMeaningfulAnswer(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.selected_keys) && obj.selected_keys.length > 0) return true;
  if (typeof obj.boolean_value === "boolean") return true;
  if (typeof obj.text_value === "string" && obj.text_value.trim() !== "") return true;
  return false;
}

export async function GET() {
  try {
    const ctx = await getAdmin(["super_admin", "admin_ujian", "operator"]);
    if (!ctx) {
      return NextResponse.json(
        { ok: false, error: "Tidak memiliki akses monitoring ujian." },
        { status: 401 }
      );
    }

    const { admin } = ctx;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const { data: settings, error: settingsError } = await admin
      .from("system_settings")
      .select(
        "exam_status, identity_mode, active_exam_id, exam_started_at, exam_ended_at"
      )
      .eq("id", 1)
      .single();

    if (settingsError || !settings) {
      return NextResponse.json(
        { ok: false, error: "Pengaturan sistem belum tersedia." },
        { status: 500 }
      );
    }

    const { data: examsData } = await admin
      .from("exams")
      .select("id, title, duration_minutes, target_question_count, status")
      .order("created_at", { ascending: false });

    const exams = (examsData ?? []).map((e) => ({
      id: String(e.id),
      title: String(e.title),
      duration_minutes: Number(e.duration_minutes || 30),
      target_question_count: Number(e.target_question_count || 10),
      status: String(e.status || "draft"),
    }));

    let activeExam = null as
      | {
          id: string;
          title: string;
          duration_minutes: number;
          target_question_count: number;
          status: string;
        }
      | null;

    if (settings.active_exam_id) {
      activeExam = exams.find((e) => e.id === settings.active_exam_id) || null;
    }

    const { data: sessionsData } = await admin
      .from("participant_sessions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    const sessions = sessionsData ?? [];
    const sessionIds = sessions.map((s) => String(s.id));

    const totalQuestionsMap = new Map<string, number>();
    const answeredMap = new Map<string, number>();

    if (sessionIds.length > 0) {
      const { data: psqRows } = await admin
        .from("participant_session_questions")
        .select("session_id")
        .in("session_id", sessionIds);

      for (const row of psqRows ?? []) {
        const sid = String(row.session_id);
        totalQuestionsMap.set(sid, (totalQuestionsMap.get(sid) || 0) + 1);
      }

      const { data: answerRows } = await admin
        .from("participant_answers")
        .select("session_id, answer_data")
        .in("session_id", sessionIds);

      for (const row of answerRows ?? []) {
        const sid = String(row.session_id);
        if (hasMeaningfulAnswer(row.answer_data)) {
          answeredMap.set(sid, (answeredMap.get(sid) || 0) + 1);
        }
      }
    }

    let deadlineMs: number | null = null;
    if (settings.exam_started_at && activeExam) {
      deadlineMs =
        new Date(settings.exam_started_at).getTime() +
        Number(activeExam.duration_minutes || 0) * 60000;
    }

    const enrichedSessions = sessions.map((s) => {
      const sid = String(s.id);
      const lastSeenMs = new Date(String(s.last_seen_at)).getTime();
      const isOnline = nowMs - lastSeenMs <= 15000;
      const statusStr = String(s.status);
      const isDisconnected =
        (statusStr === "waiting" || statusStr === "exam") && !isOnline;

      let totalQuestions = totalQuestionsMap.get(sid) || 0;
      if (
        totalQuestions === 0 &&
        activeExam &&
        (s.exam_id === activeExam.id ||
          (!s.exam_id && statusStr !== "finished"))
      ) {
        totalQuestions = activeExam.target_question_count;
      }

      return {
        ...s,
        total_score: Number(s.total_score || 0),
        max_score: Number(s.max_score || 0),
        warning_count: Number(s.warning_count || 0),
        answered_count: answeredMap.get(sid) || 0,
        total_questions: totalQuestions,
        is_online: isOnline,
        is_disconnected: isDisconnected,
      };
    });

    return NextResponse.json({
      ok: true,
      server_now: nowIso,
      settings,
      active_exam: activeExam,
      exams,
      sessions: enrichedSessions,
      remaining_seconds:
        deadlineMs !== null
          ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000))
          : null,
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
    const body = await request.json();
    const action = String(body.action || "");

    const isWarnOnly = action === "warn_participant";
    const ctx = await getAdmin(
      isWarnOnly
        ? ["super_admin", "admin_ujian", "operator"]
        : ["super_admin", "admin_ujian"]
    );

    if (!ctx) {
      return NextResponse.json(
        {
          ok: false,
          error: isWarnOnly
            ? "Tidak memiliki akses mengirim peringatan."
            : "Hanya Super Admin atau Admin Ujian yang dapat mengendalikan ujian.",
        },
        { status: 403 }
      );
    }

    const { admin, profile } = ctx;
    const nowIso = new Date().toISOString();

    if (action === "select_exam") {
      const examId = String(body.exam_id || "");
      if (!examId) {
        return NextResponse.json(
          { ok: false, error: "Pilih paket ujian terlebih dahulu." },
          { status: 400 }
        );
      }

      const { data: settings } = await admin
        .from("system_settings")
        .select("exam_status")
        .eq("id", 1)
        .single();

      if (settings?.exam_status === "running") {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ujian sedang berjalan. Hentikan ujian terlebih dahulu sebelum mengganti paket.",
          },
          { status: 400 }
        );
      }

      const { data: exam, error: examError } = await admin
        .from("exams")
        .select("id, title, status")
        .eq("id", examId)
        .single();

      if (examError || !exam) {
        return NextResponse.json(
          { ok: false, error: "Paket ujian tidak ditemukan." },
          { status: 404 }
        );
      }

      if (exam.status === "archived") {
        return NextResponse.json(
          { ok: false, error: "Paket ujian berstatus arsip tidak dapat dipilih." },
          { status: 400 }
        );
      }

      const { error: updateError } = await admin
        .from("system_settings")
        .update({
          active_exam_id: exam.id,
          exam_status: "waiting",
          exam_started_at: null,
          exam_ended_at: null,
          updated_at: nowIso,
        })
        .eq("id", 1);

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "SELECT_ACTIVE_EXAM",
        details: { exam_id: exam.id, title: exam.title },
      });

      return NextResponse.json({
        ok: true,
        message: `Paket "${exam.title}" dipilih. Sistem masuk mode ruang tunggu (waiting).`,
      });
    }

    if (action === "start_exam") {
      const { data: settings, error: settingsError } = await admin
        .from("system_settings")
        .select("active_exam_id, exam_status")
        .eq("id", 1)
        .single();

      if (settingsError || !settings) {
        return NextResponse.json(
          { ok: false, error: "Pengaturan sistem tidak ditemukan." },
          { status: 500 }
        );
      }

      if (!settings.active_exam_id) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Belum ada paket ujian yang dipilih. Klik 'Pilih & Set Mode Ruang Tunggu' terlebih dahulu.",
          },
          { status: 400 }
        );
      }

      if (settings.exam_status === "running") {
        return NextResponse.json({ ok: false, error: "Ujian sudah berjalan." }, { status: 400 });
      }

      const { data: exam, error: examError } = await admin
        .from("exams")
        .select("*")
        .eq("id", settings.active_exam_id)
        .single();

      if (examError || !exam) {
        return NextResponse.json(
          { ok: false, error: "Paket ujian tidak ditemukan." },
          { status: 404 }
        );
      }

      if (exam.status === "archived") {
        return NextResponse.json(
          {
            ok: false,
            error: "Paket ujian berstatus arsip. Aktifkan dulu di Exam Management.",
          },
          { status: 400 }
        );
      }

      const { count: qCount, error: qCountError } = await admin
        .from("exam_questions")
        .select("*", { count: "exact", head: true })
        .eq("exam_id", exam.id);

      if (qCountError) {
        return NextResponse.json({ ok: false, error: qCountError.message }, { status: 500 });
      }

      if ((qCount ?? 0) === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "Paket ujian belum memiliki soal. Tambahkan soal di Exam Builder.",
          },
          { status: 400 }
        );
      }

      const { error: updateSettingsError } = await admin
        .from("system_settings")
        .update({
          exam_status: "running",
          exam_started_at: nowIso,
          exam_ended_at: null,
          updated_at: nowIso,
        })
        .eq("id", 1);

      if (updateSettingsError) {
        return NextResponse.json({ ok: false, error: updateSettingsError.message }, { status: 500 });
      }

      if (exam.status !== "active") {
        await admin.from("exams").update({ status: "active", updated_at: nowIso }).eq("id", exam.id);
      }

      // Langsung siapkan daftar soal untuk SEMUA peserta yang sedang di ruang tunggu
      const { data: waitingSessions } = await admin
        .from("participant_sessions")
        .select("id, full_name")
        .eq("status", "waiting");

      let startedCount = 0;
      const failedParticipants: string[] = [];

      for (const ws of waitingSessions ?? []) {
        try {
          await ensureSessionExamStarted(String(ws.id));
          startedCount += 1;
        } catch (err) {
          failedParticipants.push(
            `${ws.full_name || ws.id}: ${err instanceof Error ? err.message : "gagal"}`
          );
        }
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "START_EXAM",
        details: {
          exam_id: exam.id,
          title: exam.title,
          question_count: qCount ?? 0,
          started_waiting_sessions: startedCount,
          failed_sessions: failedParticipants,
        },
      });

      if (failedParticipants.length > 0) {
        return NextResponse.json({
          ok: true,
          message: `Ujian "${exam.title}" DIMULAI. ${startedCount} peserta ruang tunggu berhasil dipindahkan. Catatan gagal: ${failedParticipants.join(
            " | "
          )}`,
        });
      }

      return NextResponse.json({
        ok: true,
        message: `Ujian "${exam.title}" DIMULAI. ${startedCount} peserta di ruang tunggu langsung dipindahkan ke halaman soal.`,
      });
    }

    if (action === "end_exam") {
      const { data: settings } = await admin
        .from("system_settings")
        .select("active_exam_id, exam_status")
        .eq("id", 1)
        .single();

      if (settings?.exam_status !== "running") {
        return NextResponse.json(
          { ok: false, error: "Ujian tidak sedang berjalan." },
          { status: 400 }
        );
      }

      await admin
        .from("system_settings")
        .update({
          exam_status: "ended",
          exam_ended_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", 1);

      // Hanya peserta berstatus 'exam' (sedang mengerjakan) yang dikunci & dinilai.
      // Peserta 'waiting' dibiarkan di ruang tunggu dengan status ujian ended.
      const { data: examSessions } = await admin
        .from("participant_sessions")
        .select("id, status")
        .eq("status", "exam");

      let finalizedCount = 0;

      for (const s of examSessions ?? []) {
        try {
          await finalizeParticipantSession(String(s.id), "ADMIN_ENDED_EXAM");
          finalizedCount += 1;
        } catch {
          // lanjutkan sesi lain
        }
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "END_EXAM",
        details: {
          exam_id: settings.active_exam_id,
          finalized_exam_sessions: finalizedCount,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Ujian dihentikan. ${finalizedCount} peserta yang sedang mengerjakan telah dikunci dan dinilai.`,
      });
    }

    if (action === "reset_to_idle") {
      const { data: settings } = await admin
        .from("system_settings")
        .select("exam_status")
        .eq("id", 1)
        .single();

      if (settings?.exam_status === "running") {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Tidak bisa reset saat ujian sedang berjalan. Hentikan ujian terlebih dahulu.",
          },
          { status: 400 }
        );
      }

      const { error: updateError } = await admin
        .from("system_settings")
        .update({
          exam_status: "idle",
          active_exam_id: null,
          exam_started_at: null,
          exam_ended_at: null,
          updated_at: nowIso,
        })
        .eq("id", 1);

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "RESET_EXAM_CONTROL_TO_IDLE",
        details: {},
      });

      return NextResponse.json({
        ok: true,
        message: "Kendali ujian direset ke Idle. Riwayat sesi lama tetap tersimpan.",
      });
    }

    if (action === "warn_participant") {
      const sessionId = String(body.session_id || "");
      const message = String(body.message || "").trim();

      if (!sessionId || !message) {
        return NextResponse.json(
          { ok: false, error: "ID peserta dan pesan peringatan wajib diisi." },
          { status: 400 }
        );
      }

      const { data: target } = await admin
        .from("participant_sessions")
        .select("id, warning_count, full_name")
        .eq("id", sessionId)
        .single();

      if (!target) {
        return NextResponse.json(
          { ok: false, error: "Sesi peserta tidak ditemukan." },
          { status: 404 }
        );
      }

      const nextCount = Number(target.warning_count || 0) + 1;

      const { error: updateError } = await admin
        .from("participant_sessions")
        .update({
          warning_count: nextCount,
          last_warning: message,
        })
        .eq("id", sessionId);

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "PARTICIPANT_WARNING",
        details: {
          session_id: sessionId,
          participant_name: target.full_name,
          message,
          warning_count: nextCount,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Peringatan dikirim ke ${target.full_name} (total peringatan: ${nextCount}).`,
      });
    }

    return NextResponse.json({ ok: false, error: "Aksi tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
import { createAdminClient } from "@/lib/supabase/admin";

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function ensureSessionExamStarted(sessionId: string) {
  const admin = createAdminClient();

  const { data: session, error: sessionError } = await admin
    .from("participant_sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    throw new Error("Sesi peserta tidak ditemukan.");
  }

  if (session.status !== "waiting") {
    return session;
  }

  const { data: settings, error: settingsError } = await admin
    .from("system_settings")
    .select("exam_status, active_exam_id, exam_started_at")
    .eq("id", 1)
    .single();

  if (settingsError || !settings) {
    throw new Error("Pengaturan sistem tidak ditemukan.");
  }

  if (settings.exam_status !== "running" || !settings.active_exam_id) {
    return session;
  }

  const { data: exam, error: examError } = await admin
    .from("exams")
    .select("*")
    .eq("id", settings.active_exam_id)
    .single();

  if (examError || !exam || exam.status === "archived") {
    throw new Error("Paket ujian tidak tersedia atau sudah diarsipkan.");
  }

  const { data: examQuestions, error: eqError } = await admin
    .from("exam_questions")
    .select("question_id, custom_points, sort_order")
    .eq("exam_id", exam.id)
    .order("sort_order", { ascending: true });

  if (eqError) {
    throw new Error(`Gagal membaca daftar soal paket ujian: ${eqError.message}`);
  }

  if (!examQuestions || examQuestions.length === 0) {
    throw new Error("Paket ujian belum memiliki soal di Exam Builder.");
  }

  const questionIds = examQuestions.map((row) => String(row.question_id));
  const { data: questionRows, error: qError } = await admin
    .from("questions")
    .select("id, options, default_points")
    .in("id", questionIds);

  if (qError) {
    throw new Error(`Gagal membaca data soal: ${qError.message}`);
  }

  const questionMeta = new Map<
    string,
    { optionKeys: string[]; defaultPoints: number }
  >();

  for (const q of questionRows ?? []) {
    const opts = Array.isArray(q.options) ? q.options : [];
    const optionKeys = opts
      .map((opt: { key?: unknown }) => String(opt?.key || ""))
      .filter(Boolean);
    questionMeta.set(String(q.id), {
      optionKeys,
      defaultPoints: Number(q.default_points || 10),
    });
  }

  let orderedItems = examQuestions.map((row, idx) => ({
    question_id: String(row.question_id),
    custom_points:
      row.custom_points !== null && row.custom_points !== undefined
        ? Number(row.custom_points)
        : null,
    sort_order: Number(row.sort_order || idx + 1),
  }));

  if (exam.shuffle_questions) {
    orderedItems = shuffleArray(orderedItems);
  }

  const nowIso = new Date().toISOString();
  const defaultExamPoints = Number(exam.default_points || 10);

  const rowsToInsert = orderedItems.map((item, idx) => {
    const meta = questionMeta.get(item.question_id);
    const basePoints = meta?.defaultPoints || defaultExamPoints;
    const maxPoints = Math.max(
      1,
      Math.round(Number(item.custom_points || defaultExamPoints || basePoints))
    );

    let optionOrder: string[] = [];
    if (meta && meta.optionKeys.length > 0) {
      optionOrder = exam.shuffle_options
        ? shuffleArray(meta.optionKeys)
        : meta.optionKeys;
    }

    return {
      session_id: sessionId,
      question_id: item.question_id,
      sort_order: idx + 1,
      option_order: optionOrder,
      max_points: maxPoints,
    };
  });

  const { error: deleteError } = await admin
    .from("participant_session_questions")
    .delete()
    .eq("session_id", sessionId);

  if (deleteError) {
    throw new Error(`Gagal membersihkan daftar soal lama: ${deleteError.message}`);
  }

  const { error: insertError } = await admin
    .from("participant_session_questions")
    .insert(rowsToInsert);

  if (insertError) {
    throw new Error(`Gagal menyimpan daftar soal peserta: ${insertError.message}`);
  }

  const { data: updatedSession, error: updateError } = await admin
    .from("participant_sessions")
    .update({
      exam_id: exam.id,
      status: "exam",
      started_at: nowIso,
      last_seen_at: nowIso,
    })
    .eq("id", sessionId)
    .select("*")
    .single();

  if (updateError || !updatedSession) {
    throw new Error(
      `Gagal mengubah status peserta menjadi mengerjakan: ${
        updateError?.message || "tidak diketahui"
      }`
    );
  }

  await admin.from("audit_logs").insert({
    actor_type: "system",
    actor_id: sessionId,
    action: "PARTICIPANT_STARTED_EXAM",
    details: {
      exam_id: exam.id,
      title: exam.title,
      question_count: rowsToInsert.length,
    },
  });

  return updatedSession;
}
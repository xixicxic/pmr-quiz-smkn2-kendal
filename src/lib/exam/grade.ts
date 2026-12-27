import { createAdminClient } from "@/lib/supabase/admin";

interface OptionItem {
  key: string;
  text: string;
  is_correct: boolean;
}

interface AssignedItem {
  question_id: string;
  max_points: number;
  sort_order: number;
}

interface FinalizeResult {
  totalScore: number;
  maxScore: number;
  gradingStatus: "auto_graded" | "needs_manual";
  needsManualCount: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function finalizeParticipantSession(
  sessionId: string,
  reason: string
): Promise<FinalizeResult> {
  const admin = createAdminClient();

  const { data: session, error: sessionError } = await admin
    .from("participant_sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    throw new Error("Sesi peserta tidak ditemukan.");
  }

  const alreadyFinished =
    session.status === "finished" && Boolean(session.finished_at);

  if (
    alreadyFinished &&
    session.grading_status &&
    session.grading_status !== "pending"
  ) {
    return {
      totalScore: Number(session.total_score || 0),
      maxScore: Number(session.max_score || 0),
      gradingStatus:
        session.grading_status === "needs_manual"
          ? "needs_manual"
          : "auto_graded",
      needsManualCount: session.grading_status === "needs_manual" ? 1 : 0,
    };
  }

  const { data: settings } = await admin
    .from("system_settings")
    .select("active_exam_id")
    .eq("id", 1)
    .single();

  const examId =
    (session.exam_id as string | null) ||
    (settings?.active_exam_id as string | null);

  if (!examId) {
    throw new Error("Paket ujian tidak ditemukan untuk sesi ini.");
  }

  const { data: exam, error: examError } = await admin
    .from("exams")
    .select("*")
    .eq("id", examId)
    .single();

  if (examError || !exam) {
    throw new Error("Paket ujian sudah tidak tersedia.");
  }

  const { data: sessionQuestions } = await admin
    .from("participant_session_questions")
    .select("question_id, max_points, sort_order")
    .eq("session_id", sessionId)
    .order("sort_order", { ascending: true });

  let assigned: AssignedItem[] = (sessionQuestions ?? []).map((row) => ({
    question_id: String(row.question_id),
    max_points: Number(row.max_points || exam.default_points || 10),
    sort_order: Number(row.sort_order || 1),
  }));

  if (assigned.length === 0) {
    const { data: examQuestions } = await admin
      .from("exam_questions")
      .select("question_id, custom_points, sort_order")
      .eq("exam_id", examId)
      .order("sort_order", { ascending: true });

    assigned = (examQuestions ?? []).map((row) => ({
      question_id: String(row.question_id),
      max_points:
        row.custom_points !== null && row.custom_points !== undefined
          ? Number(row.custom_points)
          : Number(exam.default_points || 10),
      sort_order: Number(row.sort_order || 1),
    }));
  }

  const questionIds = assigned.map((a) => a.question_id);
  const { data: questionsData } = questionIds.length
    ? await admin.from("questions").select("*").in("id", questionIds)
    : { data: [] };

  const questionMap = new Map<string, Record<string, unknown>>();
  for (const q of questionsData ?? []) {
    const rec = q as Record<string, unknown>;
    questionMap.set(String(rec.id), rec);
  }

  const { data: answersData } = await admin
    .from("participant_answers")
    .select("question_id, answer_data")
    .eq("session_id", sessionId);

  const answerMap = new Map<string, Record<string, unknown>>();
  for (const ans of answersData ?? []) {
    const rec = ans as Record<string, unknown>;
    const qid = String(rec.question_id);
    const dataVal = rec.answer_data;
    answerMap.set(
      qid,
      dataVal && typeof dataVal === "object"
        ? (dataVal as Record<string, unknown>)
        : {}
    );
  }

  const nowIso = new Date().toISOString();
  const upsertRows: Record<string, unknown>[] = [];
  let totalScore = 0;
  let maxScore = 0;
  let needsManualCount = 0;

  for (const item of assigned) {
    const q = questionMap.get(item.question_id);
    if (!q) continue;

    const qType = typeof q.type === "string" ? q.type : "multiple_choice";
    const opts = Array.isArray(q.options) ? (q.options as OptionItem[]) : [];
    const qAnswerData =
      q.answer_data && typeof q.answer_data === "object"
        ? (q.answer_data as Record<string, unknown>)
        : {};
    const qDefault =
      typeof q.default_points === "number" ? q.default_points : 10;

    const userAns = answerMap.get(item.question_id) || {};
    const maxPoints = Math.max(
      1,
      Math.round(Number(item.max_points || exam.default_points || qDefault))
    );

    let score = 0;
    let isCorrect: boolean | null = false;
    let needsManual = false;

    if (qType === "essay" || qType === "case_study") {
      const textVal =
        typeof userAns.text_value === "string" ? userAns.text_value.trim() : "";
      if (textVal) {
        needsManual = true;
        score = 0;
        isCorrect = null;
      } else {
        needsManual = false;
        score = 0;
        isCorrect = false;
      }
    } else if (qType === "true_false") {
      const userBool = userAns.boolean_value;
      const correctBool = qAnswerData.true_false_answer === true;
      if (typeof userBool === "boolean") {
        isCorrect = userBool === correctBool;
        score = isCorrect ? maxPoints : 0;
      } else {
        isCorrect = false;
        score = 0;
      }
    } else if (qType === "short_answer") {
      const textVal =
        typeof userAns.text_value === "string" ? userAns.text_value.trim() : "";
      const accepted = Array.isArray(qAnswerData.accepted_answers)
        ? (qAnswerData.accepted_answers as unknown[]).map((v) => String(v))
        : [];

      if (
        textVal &&
        accepted.some((acc) => normalizeText(acc) === normalizeText(textVal))
      ) {
        isCorrect = true;
        score = maxPoints;
      } else {
        isCorrect = false;
        score = 0;
      }
    } else {
      const selected = Array.isArray(userAns.selected_keys)
        ? (userAns.selected_keys as unknown[]).map((v) =>
            String(v).toUpperCase()
          )
        : [];
      const correctKeys = opts
        .filter((o) => o.is_correct)
        .map((o) => String(o.key).toUpperCase());

      if (selected.length === 0 || correctKeys.length === 0) {
        isCorrect = false;
        score = 0;
      } else if (qType === "multiple_choice_complex") {
        const rule = String(qAnswerData.scoring_rule || "all_or_nothing");
        const selectedSet = new Set(selected);
        const correctSet = new Set(correctKeys);
        const exact =
          selected.length === correctKeys.length &&
          correctKeys.every((k) => selectedSet.has(k));

        if (exact) {
          isCorrect = true;
          score = maxPoints;
        } else if (rule === "partial") {
          const correctSelected = correctKeys.filter((k) =>
            selectedSet.has(k)
          ).length;
          const wrongSelected = selected.filter(
            (k) => !correctSet.has(k)
          ).length;
          const incorrectTotal = Math.max(1, opts.length - correctKeys.length);
          const raw =
            (correctSelected / correctKeys.length) * maxPoints -
            (wrongSelected / incorrectTotal) * maxPoints;
          score = round2(Math.max(0, Math.min(maxPoints, raw)));
          isCorrect = false;
        } else {
          isCorrect = false;
          score = 0;
        }
      } else {
        isCorrect =
          selected.length === 1 &&
          correctKeys.length === 1 &&
          selected[0] === correctKeys[0];
        score = isCorrect ? maxPoints : 0;
      }
    }

    if (needsManual) needsManualCount += 1;
    totalScore += score;
    maxScore += maxPoints;

    upsertRows.push({
      session_id: sessionId,
      exam_id: examId,
      question_id: item.question_id,
      answer_data: userAns,
      is_correct: isCorrect,
      score_awarded: round2(score),
      max_points: maxPoints,
      needs_manual_grading: needsManual,
      graded_at: needsManual ? null : nowIso,
      updated_at: nowIso,
    });
  }

  if (upsertRows.length > 0) {
    await admin
      .from("participant_answers")
      .upsert(upsertRows, { onConflict: "session_id,question_id" });
  }

  const gradingStatus: "auto_graded" | "needs_manual" =
    needsManualCount > 0 ? "needs_manual" : "auto_graded";
  const finalTotal = round2(totalScore);

  await admin
    .from("participant_sessions")
    .update({
      exam_id: examId,
      total_score: finalTotal,
      max_score: maxScore,
      grading_status: gradingStatus,
      status: "finished",
      finished_at: session.finished_at || nowIso,
    })
    .eq("id", sessionId);

  await admin.from("audit_logs").insert({
    actor_type: "system",
    actor_id: sessionId,
    action: "FINALIZE_PARTICIPANT_SESSION",
    details: {
      reason,
      exam_id: examId,
      total_score: finalTotal,
      max_score: maxScore,
      grading_status: gradingStatus,
    },
  });

  return {
    totalScore: finalTotal,
    maxScore,
    gradingStatus,
    needsManualCount,
  };
}
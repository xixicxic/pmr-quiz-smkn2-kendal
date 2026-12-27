export type ExamRunStatus = "idle" | "waiting" | "running" | "ended";

export interface LiveSessionItem {
  id: string;
  full_name: string;
  identity_mode: "internal" | "external";
  class_name: string | null;
  school_name: string | null;
  status: "waiting" | "exam" | "finished" | "disconnected";
  exam_id: string | null;
  last_seen_at: string;
  started_at: string | null;
  finished_at: string | null;
  total_score: number;
  max_score: number;
  grading_status: string;
  warning_count: number;
  last_warning: string | null;
  is_online: boolean;
  is_disconnected: boolean;
  answered_count: number;
  total_questions: number;
  created_at: string;
}

export interface LiveExamOption {
  id: string;
  title: string;
  duration_minutes: number;
  target_question_count: number;
  status: string;
}

export interface LiveExamControlData {
  ok: boolean;
  server_now: string;
  settings: {
    exam_status: ExamRunStatus;
    identity_mode: "internal" | "external";
    active_exam_id: string | null;
    exam_started_at: string | null;
    exam_ended_at: string | null;
  };
  active_exam: LiveExamOption | null;
  exams: LiveExamOption[];
  sessions: LiveSessionItem[];
  remaining_seconds: number | null;
}

export interface ParticipantSessionStatusResponse {
  ok: boolean;
  server_now: string;
  session: {
    id: string;
    full_name: string;
    identity_mode: "internal" | "external";
    class_name: string | null;
    school_name: string | null;
    status: "waiting" | "exam" | "finished" | "disconnected";
    exam_id: string | null;
    total_score: number;
    max_score: number;
    grading_status: string;
    warning_count: number;
    last_warning: string | null;
    started_at: string | null;
    finished_at: string | null;
  };
  exam_status: ExamRunStatus;
  active_exam: {
    id: string;
    title: string;
    duration_minutes: number;
    navigation_mode: "free" | "sequential";
    result_publication: "immediate" | "after_exam" | "manual";
  } | null;
  exam_started_at: string | null;
  deadline_at: string | null;
  remaining_seconds: number | null;
}
import type { QuestionDifficulty, QuestionType } from "@/types/question";

export interface SanitizedOption {
  key: string;
  text: string;
}

export interface SanitizedQuestion {
  id: string;
  sort_order: number;
  type: QuestionType;
  category: string;
  difficulty: QuestionDifficulty;
  question_text: string;
  case_context: string | null;
  media_type: "image" | "video" | "audio" | null;
  media_url: string | null;
  max_points: number;
  answer_format: string | null;
  options: SanitizedOption[];
}

export interface ParticipantAnswerData {
  selected_keys?: string[];
  boolean_value?: boolean;
  text_value?: string;
}

export interface ParticipantExamResponse {
  ok: boolean;
  waiting?: boolean;
  finished?: boolean;
  error?: string;
  server_now?: string;
  deadline_at?: string | null;
  remaining_seconds?: number | null;
  session?: {
    id: string;
    full_name: string;
    identity_mode: "internal" | "external";
    class_name: string | null;
    school_name: string | null;
    status: "waiting" | "exam" | "finished" | "disconnected";
    exam_id: string | null;
    warning_count: number;
    last_warning: string | null;
    started_at: string | null;
    finished_at: string | null;
    total_score?: number;
    max_score?: number;
    grading_status?: string;
  };
  exam?: {
    id: string;
    title: string;
    duration_minutes: number;
    navigation_mode: "free" | "sequential";
    result_publication: "immediate" | "after_exam" | "manual";
  } | null;
  questions?: SanitizedQuestion[];
  answers?: {
    question_id: string;
    answer_data: ParticipantAnswerData;
  }[];
}
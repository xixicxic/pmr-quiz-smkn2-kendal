export type QuestionType =
  | "multiple_choice"
  | "multiple_choice_complex"
  | "true_false"
  | "short_answer"
  | "essay"
  | "case_study"
  | "image_based"
  | "media_based";

export type QuestionDifficulty = "mudah" | "sedang" | "sulit";

export type QuestionStatus = "draft" | "active" | "archived";

export interface QuestionOption {
  key: string;
  text: string;
  is_correct: boolean;
}

export interface QuestionAnswerData {
  accepted_answers?: string[];
  true_false_answer?: boolean;
  rubric?: string;
  max_score?: number;
  answer_format?: string;
}

export interface QuestionRow {
  id: string;
  code: string;
  type: QuestionType;
  category: string;
  difficulty: QuestionDifficulty;
  question_text: string;
  case_context: string | null;
  media_type: "image" | "video" | "audio" | null;
  media_url: string | null;
  options: QuestionOption[];
  answer_data: QuestionAnswerData;
  explanation: string | null;
  default_points: number;
  status: QuestionStatus;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionVersionRow {
  id: number;
  question_id: string;
  version: number;
  snapshot: Partial<QuestionRow>;
  changed_by: string | null;
  change_note: string | null;
  created_at: string;
}

export interface QuestionCategoryRow {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Pilihan Ganda",
  multiple_choice_complex: "Pilihan Ganda Kompleks",
  true_false: "Benar / Salah",
  short_answer: "Isian Singkat",
  essay: "Esai",
  case_study: "Studi Kasus",
  image_based: "Soal Bergambar",
  media_based: "Soal Video / Audio",
};
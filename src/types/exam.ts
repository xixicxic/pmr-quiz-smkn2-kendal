import type { QuestionDifficulty, QuestionType } from "@/types/question";

export type NavigationMode = "free" | "sequential";

export type ResultPublicationMode = "immediate" | "after_exam" | "manual";

export type ExamStatus = "draft" | "scheduled" | "active" | "archived";

export interface ExamRow {
  id: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  target_question_count: number;
  default_points: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  navigation_mode: NavigationMode;
  filter_category: string | null;
  filter_difficulty: QuestionDifficulty | null;
  filter_types: QuestionType[];
  schedule_start_at: string | null;
  schedule_end_at: string | null;
  result_publication: ResultPublicationMode;
  status: ExamStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExamQuestionRow {
  id: string;
  exam_id: string;
  question_id: string;
  custom_points: number | null;
  sort_order: number;
  created_at: string;
}

export interface ExamWithCounts extends ExamRow {
  selected_question_count: number;
  total_points_estimate: number;
}

export interface ExamDetailResponse {
  exam: ExamRow;
  exam_questions: ExamQuestionRow[];
}

export interface ExamQuestionPayload {
  question_id: string;
  custom_points: number | null;
  sort_order: number;
}
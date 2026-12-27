export interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  role: "super_admin" | "admin_ujian" | "operator" | "pemeriksa";
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SystemSettings {
  id: number;
  participant_pin: string;
  pin_expires_at: string | null;
  identity_mode: "internal" | "external";
  exam_status: "idle" | "waiting" | "running" | "ended";
  pin_max_attempts: number;
  updated_at: string;
}

export interface ParticipantSessionRow {
  id: string;
  session_token: string;
  identity_mode: "internal" | "external";
  full_name: string;
  class_name: string | null;
  school_name: string | null;
  status: "waiting" | "exam" | "finished" | "disconnected";
  device_fingerprint: string | null;
  ip_address: string | null;
  last_seen_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}
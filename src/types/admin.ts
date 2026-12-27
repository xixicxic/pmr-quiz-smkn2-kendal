export type AdminRole =
  | "super_admin"
  | "admin_ujian"
  | "operator"
  | "pemeriksa";

export type AdminModuleId =
  | "overview"
  | "live-monitoring"
  | "exam-management"
  | "participant-management"
  | "result-center"
  | "question-bank"
  | "media-vault"
  | "event-management"
  | "notification-center"
  | "analytics-center"
  | "security-center"
  | "audit-log"
  | "backup-recovery"
  | "settings";

export interface AdminModuleMeta {
  id: AdminModuleId;
  label: string;
  shortDesc: string;
  allowedRoles: AdminRole[];
}

export interface QuickAccessItem {
  id: string;
  label: string;
  sublabel: string;
  targetModule: AdminModuleId;
  targetTab?: string;
  badge?: string;
}
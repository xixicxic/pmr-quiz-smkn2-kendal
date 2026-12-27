"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type {
  AdminModuleId,
  AdminModuleMeta,
  AdminRole,
  QuickAccessItem,
} from "@/types/admin";
import QuestionBankModule from "@/components/admin/QuestionBankModule";
import ExamManagementModule from "@/components/admin/ExamManagementModule";
import LiveMonitoringModule from "@/components/admin/LiveMonitoringModule";
import NotificationCenterModule from "@/components/admin/NotificationCenterModule";
import ParticipantManagementModule from "@/components/admin/ParticipantManagementModule";
import AuditLogModule from "@/components/admin/AuditLogModule";

const ADMIN_MODULES: AdminModuleMeta[] = [
  {
    id: "overview",
    label: "Overview",
    shortDesc: "Ringkasan status ujian, peserta, dan akses cepat.",
    allowedRoles: ["super_admin", "admin_ujian", "operator", "pemeriksa"],
  },
  {
    id: "live-monitoring",
    label: "Live Monitoring",
    shortDesc: "Pantau peserta online, menunggu, mengerjakan, dan selesai.",
    allowedRoles: ["super_admin", "admin_ujian", "operator"],
  },
  {
    id: "exam-management",
    label: "Exam Management",
    shortDesc: "Kelola paket ujian, jadwal, durasi, pengacakan, dan publikasi.",
    allowedRoles: ["super_admin", "admin_ujian"],
  },
  {
    id: "participant-management",
    label: "Participant Management",
    shortDesc: "Daftar peserta internal/eksternal dan status kehadiran sesi.",
    allowedRoles: ["super_admin", "admin_ujian", "operator"],
  },
  {
    id: "result-center",
    label: "Result Center",
    shortDesc: "Rekap nilai, peringkat, rekap kelas/sekolah, ekspor Excel/PDF.",
    allowedRoles: ["super_admin", "admin_ujian", "pemeriksa"],
  },
  {
    id: "question-bank",
    label: "Question Bank",
    shortDesc: "Bank soal, kategori, bobot, versi, impor Excel/Word/PDF.",
    allowedRoles: ["super_admin", "admin_ujian", "pemeriksa"],
  },
  {
    id: "media-vault",
    label: "Media Vault",
    shortDesc: "Penyimpanan foto, video, PDF, Word, dan Excel privat.",
    allowedRoles: ["super_admin", "admin_ujian", "operator"],
  },
  {
    id: "event-management",
    label: "Event Management",
    shortDesc: "Pengaturan event/agenda kuis PMR dan sesi khusus.",
    allowedRoles: ["super_admin", "admin_ujian"],
  },
  {
    id: "notification-center",
    label: "Notification Center",
    shortDesc: "Pengumuman, peringatan, dan pesan ke ruang tunggu peserta.",
    allowedRoles: ["super_admin", "admin_ujian", "operator"],
  },
  {
    id: "analytics-center",
    label: "Analytics Center",
    shortDesc: "Analisis distribusi nilai, tingkat kesulitan soal, dan performa.",
    allowedRoles: ["super_admin", "admin_ujian", "pemeriksa"],
  },
  {
    id: "security-center",
    label: "Security Center",
    shortDesc: "PIN bersama, batas percobaan login, sesi ganda, dan 2FA admin.",
    allowedRoles: ["super_admin", "admin_ujian"],
  },
  {
    id: "audit-log",
    label: "Audit Log",
    shortDesc: "Catatan aktivitas admin dan peristiwa penting sistem.",
    allowedRoles: ["super_admin", "admin_ujian", "operator"],
  },
  {
    id: "backup-recovery",
    label: "Backup & Recovery",
    shortDesc: "Pencadangan data ujian, bank soal, dan pemulihan.",
    allowedRoles: ["super_admin"],
  },
  {
    id: "settings",
    label: "Settings",
    shortDesc: "Mode identitas internal/eksternal, peran, dan izin akses.",
    allowedRoles: ["super_admin"],
  },
];

const QUICK_ACCESS_ITEMS: QuickAccessItem[] = [
  {
    id: "qa-live-monitoring",
    label: "Live Monitoring",
    sublabel: "Pantau peserta real-time",
    targetModule: "live-monitoring",
    badge: "Live",
  },
  {
    id: "qa-media-vault",
    label: "Media Vault",
    sublabel: "Penyimpanan file privat",
    targetModule: "media-vault",
  },
  {
    id: "qa-galeri-foto",
    label: "Galeri Foto",
    sublabel: "Koleksi foto kegiatan",
    targetModule: "media-vault",
    targetTab: "foto",
  },
  {
    id: "qa-video-center",
    label: "Video Center",
    sublabel: "Intro, loading, waiting",
    targetModule: "media-vault",
    targetTab: "video",
  },
  {
    id: "qa-dokumen",
    label: "Dokumen",
    sublabel: "PDF, Word, Excel",
    targetModule: "media-vault",
    targetTab: "dokumen",
  },
  {
    id: "qa-live-score",
    label: "Live Score",
    sublabel: "Papan skor langsung",
    targetModule: "result-center",
    targetTab: "live-score",
  },
  {
    id: "qa-display-screen",
    label: "Display Screen",
    sublabel: "Mode proyektor publik",
    targetModule: "result-center",
    targetTab: "display",
  },
  {
    id: "qa-statistik-nilai",
    label: "Statistik Nilai",
    sublabel: "Rata-rata & sebaran",
    targetModule: "analytics-center",
  },
];

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  admin_ujian: "Admin Ujian",
  operator: "Operator",
  pemeriksa: "Pemeriksa",
};

interface AdminDashboardProps {
  initialProfile: {
    id: string;
    email: string;
    full_name: string;
    role: AdminRole;
    is_active: boolean;
  };
  initialPermissions: {
    module_id: string;
    can_view: boolean;
    can_edit: boolean;
  }[];
  initialSettings: {
    participant_pin: string;
    identity_mode: "internal" | "external";
    exam_status: "idle" | "waiting" | "running" | "ended";
    pin_max_attempts: number;
  };
  initialAuditLogs: {
    id: number;
    actor_type: string;
    actor_id: string | null;
    action: string;
    details: Record<string, unknown>;
    created_at: string;
  }[];
}

export default function AdminDashboard({
  initialProfile,
  initialPermissions,
  initialSettings,
  initialAuditLogs,
}: AdminDashboardProps) {
  const [activeModule, setActiveModule] = useState<AdminModuleId>("overview");
  const [previewRole, setPreviewRole] = useState<AdminRole | "">("");
  const [quickPanelOpen, setQuickPanelOpen] = useState(false);
  const [mediaSubTab, setMediaSubTab] = useState<string>("semua");
  const [resultSubTab, setResultSubTab] = useState<string>("semua");

  const [pinValue, setPinValue] = useState(initialSettings.participant_pin);
  const [identityMode, setIdentityMode] = useState<"internal" | "external">(
    initialSettings.identity_mode
  );
  const [pinMaxAttempts, setPinMaxAttempts] = useState(
    initialSettings.pin_max_attempts
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");

  const realRole = initialProfile.role;
  const effectiveRole = (previewRole || realRole) as AdminRole;

  const currentModuleMeta =
    ADMIN_MODULES.find((m) => m.id === activeModule) || ADMIN_MODULES[0];

  const isAllowed = (() => {
    if (effectiveRole !== realRole) {
      return currentModuleMeta.allowedRoles.includes(effectiveRole);
    }
    if (realRole === "super_admin") return true;
    const perm = initialPermissions.find((p) => p.module_id === activeModule);
    return Boolean(perm?.can_view);
  })();

  const handleSelectModule = (moduleId: AdminModuleId) => {
    setActiveModule(moduleId);
    if (moduleId === "media-vault") setMediaSubTab("semua");
    if (moduleId === "result-center") setResultSubTab("semua");
    setSettingsMessage("");
    setSettingsError("");
  };

  const handleQuickAccessClick = (item: QuickAccessItem) => {
    setActiveModule(item.targetModule);
    if (item.targetTab) {
      if (item.targetModule === "media-vault") setMediaSubTab(item.targetTab);
      if (item.targetModule === "result-center")
        setResultSubTab(item.targetTab);
    }
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/admin/login";
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMessage("");
    setSettingsError("");

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participant_pin: pinValue,
          identity_mode: identityMode,
          pin_max_attempts: pinMaxAttempts,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setSettingsError(data.error || "Gagal menyimpan pengaturan.");
      } else {
        setPinValue(data.settings.participant_pin);
        setIdentityMode(data.settings.identity_mode);
        setPinMaxAttempts(data.settings.pin_max_attempts);
        setSettingsMessage(
          "Pengaturan berhasil disimpan ke Supabase dan dicatat di Audit Log."
        );
      }
    } catch {
      setSettingsError("Terjadi kesalahan jaringan.");
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F8F7F7] text-pmr-charcoal flex">
      {/* SIDEBAR */}
      <aside className="w-56 lg:w-64 shrink-0 bg-[#18181B] text-white flex flex-col border-r border-black/40">
        <div className="px-4 lg:px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-pmr-red flex items-center justify-center font-bold text-sm shadow shrink-0">
              PMR
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight leading-tight truncate">
                PMR QUIZ
              </p>
              <p className="text-[11px] text-gray-400 truncate">
                SMKN 2 KENDAL • Admin
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {ADMIN_MODULES.map((mod) => {
            const isActive = activeModule === mod.id;
            const roleAllowed =
              realRole === "super_admin"
                ? true
                : Boolean(
                    initialPermissions.find(
                      (p) => p.module_id === mod.id && p.can_view
                    )
                  );
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => handleSelectModule(mod.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${
                  isActive
                    ? "bg-pmr-red text-white font-semibold shadow-sm"
                    : roleAllowed
                    ? "text-gray-300 hover:bg-white/10 hover:text-white"
                    : "text-gray-500 hover:bg-white/5"
                }`}
              >
                <span className="truncate">{mod.label}</span>
                {!roleAllowed && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-400 shrink-0">
                    Terkunci
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-gray-400 space-y-2">
          <div>
            <p className="font-semibold text-gray-200 truncate">
              {initialProfile.full_name}
            </p>
            <p className="truncate">{initialProfile.email}</p>
            <p className="text-pmr-red font-bold mt-0.5">
              {ROLE_LABELS[realRole]}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 rounded-lg bg-white/10 hover:bg-pmr-red text-white text-xs font-semibold transition-colors"
          >
            Keluar (Logout)
          </button>
        </div>
      </aside>

      {/* AREA KANAN */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-16 bg-white border-b border-pmr-border px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-lg bg-pmr-softred text-pmr-darkred text-[11px] font-bold border border-pmr-border">
              ADMIN DESKTOP
            </span>
            <h1 className="text-base font-bold text-pmr-charcoal">
              {currentModuleMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {realRole === "super_admin" && (
              <div className="flex items-center gap-2 bg-pmr-softred border border-pmr-border rounded-xl px-3 py-1.5">
                <span className="text-[11px] text-pmr-darkred font-semibold">
                  Uji Tampilan Peran:
                </span>
                <select
                  value={previewRole}
                  onChange={(e) =>
                    setPreviewRole(e.target.value as AdminRole | "")
                  }
                  className="bg-white border border-pmr-border rounded-lg px-2 py-1 text-xs font-semibold text-pmr-charcoal focus:outline-none"
                >
                  <option value="">Akun Asli ({ROLE_LABELS[realRole]})</option>
                  <option value="admin_ujian">Admin Ujian</option>
                  <option value="operator">Operator</option>
                  <option value="pemeriksa">Pemeriksa</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setQuickPanelOpen((v) => !v)}
              className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold transition-colors shadow-sm shrink-0"
            >
              Quick Panel
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-6 overflow-y-auto">
          {!isAllowed ? (
            <div className="bg-white border border-pmr-border rounded-2xl p-8 max-w-xl">
              <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
                Akses Terbatas
              </span>
              <h2 className="text-lg font-bold text-pmr-charcoal mt-3">
                Peran {ROLE_LABELS[effectiveRole]} tidak memiliki izin ke modul{" "}
                {currentModuleMeta.label}
              </h2>
              <p className="text-xs text-gray-600 mt-2 leading-relaxed">
                Hak akses modul diambil dari tabel <code>role_permissions</code>{" "}
                di Supabase.
              </p>
              <button
                type="button"
                onClick={() => setActiveModule("overview")}
                className="mt-5 px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold"
              >
                Kembali ke Overview
              </button>
            </div>
          ) : activeModule === "overview" ? (
            <>
              <section className="bg-white border border-pmr-border rounded-2xl p-5 lg:p-6 shadow-sm">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div>
                    <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
                      Terhubung Supabase • Monitoring &amp; Notifikasi Aktif
                    </span>
                    <h2 className="text-xl font-bold text-pmr-charcoal mt-2">
                      Selamat Datang, {initialProfile.full_name}
                    </h2>
                    <p className="text-xs text-gray-600 mt-1 max-w-2xl leading-relaxed">
                      Akun Anda masuk sebagai <strong>{ROLE_LABELS[realRole]}</strong>.
                      Live Monitoring, Manajemen Peserta, Notification Center, dan Audit Log sudah terhubung ke database.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center shrink-0">
                    <div className="px-3 py-3 rounded-xl bg-pmr-softred border border-pmr-border">
                      <p className="text-[11px] text-gray-500">Mode Identitas</p>
                      <p className="text-sm font-bold text-pmr-darkred mt-0.5 capitalize">
                        {identityMode}
                      </p>
                    </div>
                    <div className="px-3 py-3 rounded-xl bg-pmr-softred border border-pmr-border">
                      <p className="text-[11px] text-gray-500">Peran Aktif</p>
                      <p className="text-sm font-bold text-pmr-charcoal mt-0.5">
                        {ROLE_LABELS[realRole]}
                      </p>
                    </div>
                    <div className="px-3 py-3 rounded-xl bg-pmr-softred border border-pmr-border">
                      <p className="text-[11px] text-gray-500">Status Ujian</p>
                      <p className="text-sm font-bold text-pmr-red mt-0.5 uppercase">
                        {initialSettings.exam_status}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="bg-white border border-pmr-border rounded-2xl p-5 lg:p-6 shadow-sm">
                <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                  <div>
                    <h3 className="text-base font-bold text-pmr-charcoal">
                      Quick Access Center
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      8 akses cepat berbentuk tile persegi.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-pmr-darkred bg-pmr-softred border border-pmr-border px-3 py-1 rounded-full">
                    8 Tile Persegi
                  </span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                  {QUICK_ACCESS_ITEMS.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickAccessClick(item)}
                      className="aspect-square rounded-2xl border border-pmr-border bg-gradient-to-br from-white to-pmr-softred/60 hover:border-pmr-red hover:shadow-md transition-all p-4 flex flex-col justify-between text-left group"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="w-9 h-9 rounded-xl bg-pmr-red/10 border border-pmr-border text-pmr-darkred flex items-center justify-center text-xs font-bold group-hover:bg-pmr-red group-hover:text-white transition-colors">
                          0{idx + 1}
                        </span>
                        {item.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-pmr-red text-white text-[10px] font-bold">
                            {item.badge}
                          </span>
                        )}
                      </div>

                      <div>
                        <p className="text-sm font-bold text-pmr-charcoal group-hover:text-pmr-darkred transition-colors">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-1 leading-snug">
                          {item.sublabel}
                        </p>
                      </div>

                      <div className="w-full flex items-center justify-between border-t border-pmr-border/70 pt-2">
                        <span className="text-[10px] text-gray-400 uppercase tracking-wider">
                          Buka Modul
                        </span>
                        <span className="text-xs font-bold text-pmr-red">→</span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <section className="bg-white border border-pmr-border rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-pmr-border pb-4">
                <div>
                  <h2 className="text-lg font-bold text-pmr-charcoal">
                    {currentModuleMeta.label}
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {currentModuleMeta.shortDesc}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred text-xs font-semibold">
                  Modul Aktif
                </span>
              </div>

              {/* MODUL NYATA */}
              {activeModule === "live-monitoring" && (
                <LiveMonitoringModule currentRole={realRole} />
              )}

              {activeModule === "participant-management" && (
                <ParticipantManagementModule currentRole={realRole} />
              )}

              {activeModule === "notification-center" && (
                <NotificationCenterModule currentRole={realRole} />
              )}

              {activeModule === "audit-log" && (
                <AuditLogModule initialLogs={initialAuditLogs} />
              )}

              {activeModule === "question-bank" && (
                <QuestionBankModule currentRole={realRole} />
              )}

              {activeModule === "exam-management" && (
                <ExamManagementModule currentRole={realRole} />
              )}

              {(activeModule === "settings" ||
                activeModule === "security-center") && (
                <form
                  onSubmit={handleSaveSettings}
                  className="rounded-xl border border-pmr-border p-5 space-y-4 max-w-xl"
                >
                  <div>
                    <h3 className="text-sm font-bold text-pmr-charcoal">
                      Pengaturan Ujian &amp; PIN Peserta (Tersimpan ke Supabase)
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Perubahan di sini langsung mengubah PIN dan Mode Identitas di halaman peserta.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-pmr-charcoal mb-1">
                      PIN Bersama Peserta
                    </label>
                    <input
                      type="text"
                      value={pinValue}
                      onChange={(e) => setPinValue(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-pmr-border text-sm font-bold tracking-wider focus:outline-none focus:ring-2 focus:ring-pmr-red"
                      placeholder="Contoh: PMR2026"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-pmr-charcoal mb-1">
                      Batas Percobaan PIN Salah (per 15 menit)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={pinMaxAttempts}
                      onChange={(e) => setPinMaxAttempts(Number(e.target.value))}
                      className="w-32 px-3.5 py-2 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-pmr-charcoal mb-2">
                      Mode Identitas Peserta
                    </label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setIdentityMode("internal")}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
                          identityMode === "internal"
                            ? "bg-pmr-red text-white border-pmr-red"
                            : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                        }`}
                      >
                        Internal (Nama &amp; Kelas)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIdentityMode("external")}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
                          identityMode === "external"
                            ? "bg-pmr-red text-white border-pmr-red"
                            : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                        }`}
                      >
                        Eksternal (Nama &amp; Sekolah)
                      </button>
                    </div>
                  </div>

                  {settingsMessage && (
                    <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-2.5 text-xs text-green-800 font-medium">
                      {settingsMessage}
                    </div>
                  )}

                  {settingsError && (
                    <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-2.5 text-xs text-pmr-darkred font-medium">
                      {settingsError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingSettings
                      ? "Menyimpan ke Supabase..."
                      : "Simpan Pengaturan ke Supabase"}
                  </button>
                </form>
              )}

              {/* MODUL LAINNYA (SEMENTARA) */}
              {![
                "live-monitoring",
                "participant-management",
                "notification-center",
                "audit-log",
                "question-bank",
                "exam-management",
                "settings",
                "security-center",
              ].includes(activeModule) && (
                <div className="rounded-xl bg-pmr-softred border border-pmr-border p-4 text-xs text-gray-700">
                  <p className="font-semibold text-pmr-darkred">
                    Modul {currentModuleMeta.label} Aktif
                  </p>
                  <p className="mt-1">
                    Kerangka tampilan siap. Data operasional penuh untuk modul ini akan dihubungkan pada FASE 6–7.
                  </p>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* QUICK PANEL */}
      {quickPanelOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30">
          <div className="w-96 max-w-full bg-white h-full border-l border-pmr-border shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-pmr-border flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-pmr-charcoal">
                  Quick Panel
                </h3>
                <p className="text-[11px] text-gray-500">
                  Akses cepat dari halaman admin mana pun
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickPanelOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-pmr-border text-xs font-semibold hover:bg-pmr-softred"
              >
                Tutup
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="rounded-xl bg-pmr-softred border border-pmr-border p-4 space-y-1.5">
                <p className="font-bold text-pmr-darkred">Ringkasan Cepat</p>
                <p>
                  Admin:{" "}
                  <span className="font-semibold text-pmr-charcoal">
                    {initialProfile.full_name} ({ROLE_LABELS[realRole]})
                  </span>
                </p>
                <p>
                  Modul dibuka:{" "}
                  <span className="font-semibold text-pmr-charcoal">
                    {currentModuleMeta.label}
                  </span>
                </p>
                <p>
                  Mode Identitas:{" "}
                  <span className="font-semibold text-pmr-charcoal uppercase">
                    {identityMode}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-pmr-border p-4 space-y-2">
                <p className="font-bold text-pmr-charcoal">
                  Jendela Peserta &amp; Server
                </p>
                <a
                  href="/"
                  target="_blank"
                  rel="noreferrer"
                  className="block w-full text-center py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold"
                >
                  Buka Halaman Peserta (/)
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
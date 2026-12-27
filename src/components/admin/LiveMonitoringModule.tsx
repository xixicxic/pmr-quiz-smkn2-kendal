"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AdminRole } from "@/types/admin";
import type {
  LiveExamControlData,
  LiveSessionItem,
} from "@/types/session";

interface LiveMonitoringModuleProps {
  currentRole: AdminRole;
}

const STATUS_LABEL: Record<string, string> = {
  waiting: "Ruang Tunggu",
  exam: "Mengerjakan",
  finished: "Selesai",
  disconnected: "Terputus",
};

function formatSeconds(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "-";
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}j ${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}d`;
  }
  return `${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}d`;
}

export default function LiveMonitoringModule({
  currentRole,
}: LiveMonitoringModuleProps) {
  const canControl = ["super_admin", "admin_ujian"].includes(currentRole);
  const canWarn = ["super_admin", "admin_ujian", "operator"].includes(currentRole);

  const [data, setData] = useState<LiveExamControlData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState("");

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/exam-control", { cache: "no-store" });
      const json = (await res.json()) as LiveExamControlData & { error?: string };
      if (!res.ok || !json.ok) {
        setLoadError(json.error || "Gagal memuat data monitoring.");
      } else {
        setLoadError("");
        setData(json);
      }
    } catch {
      setLoadError("Terjadi kesalahan jaringan saat memuat monitoring.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => {
      loadDataRef.current();
    }, 3000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("pmr-live-monitoring")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_settings" },
        () => {
          loadDataRef.current();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "participant_sessions" },
        () => {
          loadDataRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    if (!selectedExamId) {
      setSelectedExamId(
        data.settings.active_exam_id || data.exams[0]?.id || ""
      );
    }
  }, [data, selectedExamId]);

  const postAction = async (action: string, extra?: Record<string, unknown>) => {
    setBusyAction(true);
    setActionMsg("");
    setActionErr("");
    try {
      const res = await fetch("/api/admin/exam-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !json.ok) {
        setActionErr(json.error || "Aksi gagal dijalankan.");
      } else {
        setActionMsg(json.message || "Aksi berhasil.");
      }
      await loadData();
    } catch {
      setActionErr("Terjadi kesalahan jaringan saat mengirim aksi.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleWarn = (s: LiveSessionItem) => {
    const msg = window.prompt(
      `Kirim peringatan ke ${s.full_name}:`,
      s.last_warning || "Mohon jaga integritas ujian dan jangan membuka aplikasi lain."
    );
    if (!msg || !msg.trim()) return;
    postAction("warn_participant", { session_id: s.id, message: msg.trim() });
  };

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-pmr-border bg-white p-6 text-xs text-gray-500">
        Memuat data monitoring ujian...
      </div>
    );
  }

  const settings = data?.settings;
  const activeExam = data?.active_exam || null;
  const sessions = data?.sessions || [];
  const examStatus = settings?.exam_status || "idle";

  const totalParticipants = sessions.length;
  const onlineCount = sessions.filter((s) => s.is_online).length;
  const waitingCount = sessions.filter((s) => s.status === "waiting").length;
  const examCount = sessions.filter((s) => s.status === "exam").length;
  const finishedCount = sessions.filter((s) => s.status === "finished").length;
  const disconnectedCount = sessions.filter((s) => s.is_disconnected).length;

  const statusBadgeClass: Record<string, string> = {
    idle: "bg-gray-100 text-gray-700 border-gray-300",
    waiting: "bg-amber-50 text-amber-800 border-amber-300",
    running: "bg-green-50 text-green-800 border-green-300",
    ended: "bg-pmr-softred text-pmr-darkred border-pmr-border",
  };

  return (
    <div className="space-y-5">
      {actionMsg && (
        <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
          {actionErr}
        </div>
      )}
      {loadError && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
          {loadError}
        </div>
      )}

      {/* PANEL KENDALI UJIAN */}
      <section className="rounded-2xl border border-pmr-border bg-white p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-3">
          <div>
            <h2 className="text-base font-bold text-pmr-charcoal">
              Kendali Ujian &amp; Ruang Tunggu Real-Time
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Pilih paket ujian, atur ruang tunggu, lalu mulai ujian. Semua peserta akan menerima instruksi dari server.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-gray-500">Status Ujian:</span>
            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold border uppercase ${
                statusBadgeClass[examStatus] || statusBadgeClass.idle
              }`}
            >
              {examStatus}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3">
            <p className="text-[11px] text-gray-500">Paket Ujian Aktif</p>
            <p className="font-bold text-pmr-charcoal mt-0.5">
              {activeExam ? activeExam.title : "Belum ada paket dipilih"}
            </p>
            {activeExam && (
              <p className="text-[11px] text-gray-500 mt-0.5">
                Durasi {activeExam.duration_minutes} menit • Target{" "}
                {activeExam.target_question_count} soal
              </p>
            )}
          </div>

          <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3">
            <p className="text-[11px] text-gray-500">Sisa Waktu Server</p>
            <p className="text-lg font-bold text-pmr-red font-mono mt-0.5">
              {examStatus === "running"
                ? formatSeconds(data?.remaining_seconds ?? null)
                : "-"}
            </p>
            <p className="text-[11px] text-gray-500">
              Berdasarkan waktu server Supabase
            </p>
          </div>

          <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3">
            <p className="text-[11px] text-gray-500">Waktu Server Saat Ini</p>
            <p className="font-semibold text-pmr-charcoal mt-0.5">
              {data ? new Date(data.server_now).toLocaleTimeString("id-ID") : "-"}
            </p>
          </div>

          <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3">
            <p className="text-[11px] text-gray-500">Peran Anda</p>
            <p className="font-bold text-pmr-charcoal mt-0.5">{currentRole}</p>
            <p className="text-[11px] text-gray-500">
              {canControl
                ? "Boleh memulai / menghentikan ujian"
                : "Hanya memantau & mengirim peringatan"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="min-w-[260px] flex-1">
            <label className="block font-semibold mb-1">
              Pilih Paket Ujian (dari Exam Management)
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
            >
              <option value="">-- Pilih Paket Ujian --</option>
              {(data?.exams || []).map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.title} ({exam.duration_minutes} menit, target{" "}
                  {exam.target_question_count} soal) [{exam.status}]
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={busyAction || !canControl || !selectedExamId || examStatus === "running"}
            onClick={() => postAction("select_exam", { exam_id: selectedExamId })}
            className="px-4 py-2.5 rounded-xl border border-pmr-red bg-white hover:bg-pmr-softred text-pmr-darkred font-semibold disabled:opacity-50"
          >
            Pilih &amp; Set Mode Ruang Tunggu
          </button>

          <button
            type="button"
            disabled={
              busyAction ||
              !canControl ||
              !settings?.active_exam_id ||
              examStatus === "running"
            }
            onClick={() => postAction("start_exam")}
            className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-bold shadow-sm disabled:opacity-50"
          >
            MULAI UJIAN
          </button>

          <button
            type="button"
            disabled={busyAction || !canControl || examStatus !== "running"}
            onClick={() => {
              if (
                window.confirm(
                  "Hentikan ujian sekarang? Semua jawaban peserta akan dikunci dan dinilai."
                )
              ) {
                postAction("end_exam");
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-pmr-charcoal hover:bg-black text-white font-semibold disabled:opacity-50"
          >
            HENTIKAN UJIAN
          </button>

          <button
            type="button"
            disabled={busyAction || !canControl || examStatus === "running"}
            onClick={() => {
              if (
                window.confirm(
                  "Reset kendali ujian ke Idle? Riwayat sesi peserta lama tetap tersimpan."
                )
              ) {
                postAction("reset_to_idle");
              }
            }}
            className="px-4 py-2.5 rounded-xl border border-pmr-border hover:bg-pmr-softred font-semibold disabled:opacity-50"
          >
            Reset ke Idle
          </button>
        </div>

        {(data?.exams || []).length === 0 && (
          <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3 text-xs text-pmr-darkred">
            Belum ada paket ujian. Buat paket terlebih dahulu di menu{" "}
            <strong>Exam Management</strong>.
          </div>
        )}
      </section>

      {/* STATISTIK PESERTA */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Total Peserta</p>
          <p className="text-xl font-bold text-pmr-charcoal mt-1">
            {totalParticipants}
          </p>
        </div>
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Online (15 dtk)</p>
          <p className="text-xl font-bold text-green-700 mt-1">{onlineCount}</p>
        </div>
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Ruang Tunggu</p>
          <p className="text-xl font-bold text-amber-700 mt-1">{waitingCount}</p>
        </div>
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Mengerjakan</p>
          <p className="text-xl font-bold text-pmr-red mt-1">{examCount}</p>
        </div>
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Selesai</p>
          <p className="text-xl font-bold text-pmr-charcoal mt-1">
            {finishedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-pmr-border bg-white p-4">
          <p className="text-[11px] text-gray-500">Terputus</p>
          <p className="text-xl font-bold text-amber-700 mt-1">
            {disconnectedCount}
          </p>
        </div>
      </section>

      {/* TABEL PESERTA */}
      <section className="border border-pmr-border rounded-2xl bg-white overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-pmr-border flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-pmr-charcoal">
            Daftar Peserta &amp; Aktivitas
          </h3>
          <p className="text-[11px] text-gray-500">
            Terputus koneksi tidak otomatis disimpulkan sebagai kecurangan; sistem hanya mencatat aktivitas dan peringatan.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
              <tr>
                <th className="px-3 py-2.5">Nama Peserta</th>
                <th className="px-3 py-2.5">Mode / Kelas / Sekolah</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Koneksi</th>
                <th className="px-3 py-2.5">Progres</th>
                <th className="px-3 py-2.5">Nilai</th>
                <th className="px-3 py-2.5">Peringatan</th>
                <th className="px-3 py-2.5">Terakhir Terlihat</th>
                {canWarn && <th className="px-3 py-2.5">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {sessions.length === 0 ? (
                <tr>
                  <td
                    colSpan={canWarn ? 9 : 8}
                    className="px-4 py-8 text-center text-gray-500"
                  >
                    Belum ada peserta yang terdaftar di sesi ini. Setelah halaman peserta FASE 4 BAGIAN 2 aktif, daftar akan terisi otomatis.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const effectiveStatus = s.is_disconnected
                    ? "disconnected"
                    : s.status;
                  return (
                    <tr
                      key={s.id}
                      className="border-b border-pmr-border/70 hover:bg-pmr-softred/30"
                    >
                      <td className="px-3 py-2.5 font-semibold text-pmr-charcoal whitespace-nowrap">
                        {s.full_name}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="capitalize">{s.identity_mode}</span>
                        {" • "}
                        {s.identity_mode === "internal"
                          ? s.class_name || "-"
                          : s.school_name || "-"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            effectiveStatus === "exam"
                              ? "bg-pmr-softred text-pmr-darkred border-pmr-red"
                              : effectiveStatus === "waiting"
                              ? "bg-amber-50 text-amber-800 border-amber-300"
                              : effectiveStatus === "finished"
                              ? "bg-green-50 text-green-800 border-green-300"
                              : "bg-gray-100 text-gray-700 border-gray-300"
                          }`}
                        >
                          {STATUS_LABEL[effectiveStatus] || effectiveStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {s.is_online ? (
                          <span className="text-green-700 font-semibold">
                            Online
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold">
                            Terputus
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {s.total_questions > 0
                          ? `${s.answered_count} / ${s.total_questions}`
                          : "-"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {s.status === "finished" ? (
                          <span className="font-bold text-pmr-darkred">
                            {s.total_score} / {s.max_score}
                            {s.grading_status === "needs_manual" && (
                              <span className="ml-1 text-[10px] font-normal text-amber-700">
                                (perlu koreksi esai)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-[180px]">
                        {s.warning_count > 0 ? (
                          <div className="text-[11px] text-pmr-darkred font-semibold">
                            {s.warning_count}x peringatan
                            {s.last_warning && (
                              <p className="font-normal text-gray-600 truncate">
                                {s.last_warning}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">
                            Tidak ada
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-gray-500">
                        {new Date(s.last_seen_at).toLocaleTimeString("id-ID")}
                      </td>
                      {canWarn && (
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleWarn(s)}
                            className="px-2.5 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold disabled:opacity-50"
                          >
                            Kirim Peringatan
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AdminRole } from "@/types/admin";

interface ParticipantRow {
  id: string;
  full_name: string;
  identity_mode: "internal" | "external";
  class_name: string | null;
  school_name: string | null;
  status: "waiting" | "exam" | "finished" | "disconnected";
  is_online: boolean;
  is_disconnected: boolean;
  answered_count: number;
  total_questions: number;
  total_score: number;
  max_score: number;
  grading_status: string;
  warning_count: number;
  last_warning: string | null;
  last_seen_at: string;
  created_at: string;
}

interface ParticipantManagementModuleProps {
  currentRole: AdminRole;
}

const STATUS_TEXT: Record<string, string> = {
  waiting: "Ruang Tunggu",
  exam: "Mengerjakan",
  finished: "Selesai",
  disconnected: "Terputus",
};

export default function ParticipantManagementModule({
  currentRole,
}: ParticipantManagementModuleProps) {
  const canWarn = ["super_admin", "admin_ujian", "operator"].includes(currentRole);
  const canReset = ["super_admin", "admin_ujian", "operator"].includes(currentRole);
  const canDelete = ["super_admin", "admin_ujian"].includes(currentRole);

  const [rows, setRows] = useState<ParticipantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/admin/participants?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal memuat daftar peserta.");
      } else {
        setRows(data.sessions || []);
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat memuat peserta.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(loadData, 250);
    return () => clearTimeout(timer);
  }, [loadData]);

  const postAction = async (
    sessionId: string,
    action: string,
    message?: string
  ) => {
    setBusyId(sessionId);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch("/api/admin/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          session_id: sessionId,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Aksi gagal.");
      } else {
        setInfoMsg(data.message || "Aksi berhasil.");
        await loadData();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat mengirim aksi.");
    } finally {
      setBusyId(null);
    }
  };

  const handleWarn = (row: ParticipantRow) => {
    const msg = window.prompt(
      `Kirim peringatan ke ${row.full_name}:`,
      row.last_warning || "Mohon fokus mengerjakan ujian dan jangan membuka aplikasi lain."
    );
    if (!msg || !msg.trim()) return;
    postAction(row.id, "warn_participant", msg.trim());
  };

  const handleReset = (row: ParticipantRow) => {
    if (
      !window.confirm(
        `Reset sesi "${row.full_name}"? Sesi akan dikunci (nilai 0) dan perangkat dibebaskan agar peserta bisa masuk ulang.`
      )
    ) {
      return;
    }
    postAction(row.id, "reset_session");
  };

  const handleDelete = (row: ParticipantRow) => {
    if (
      !window.confirm(
        `Hapus permanen sesi "${row.full_name}" beserta jawabannya? Tindakan ini tidak dapat dibatalkan.`
      )
    ) {
      return;
    }
    postAction(row.id, "delete_session");
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-3">
        <div>
          <h3 className="text-base font-bold text-pmr-charcoal">
            Manajemen Peserta &amp; Sesi
          </h3>
          <p className="text-gray-500 mt-0.5">
            Pantau seluruh peserta, kirim peringatan, bebaskan perangkat yang tertinggal, atau hapus sesi uji coba.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-xl border border-pmr-border bg-white hover:bg-pmr-softred text-pmr-darkred font-semibold"
        >
          Muat Ulang
        </button>
      </div>

      {infoMsg && (
        <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-green-800 font-medium">
          {infoMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-pmr-darkred font-medium">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-pmr-softred/60 border border-pmr-border rounded-2xl p-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, kelas, sekolah..."
          className="md:col-span-2 px-3.5 py-2 rounded-xl border border-pmr-border bg-white"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-pmr-border bg-white"
        >
          <option value="">Semua Status</option>
          <option value="online">Sedang Online</option>
          <option value="disconnected">Terputus Koneksi</option>
          <option value="waiting">Ruang Tunggu</option>
          <option value="exam">Mengerjakan</option>
          <option value="finished">Selesai</option>
        </select>
        <div className="flex items-center justify-end text-[11px] text-gray-600 font-semibold">
          Total tampil: {rows.length} peserta
        </div>
      </div>

      <div className="border border-pmr-border rounded-2xl bg-white overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
              <tr>
                <th className="px-3 py-2.5">Nama Peserta</th>
                <th className="px-3 py-2.5">Mode / Kelas / Sekolah</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Koneksi</th>
                <th className="px-3 py-2.5">Progres</th>
                <th className="px-3 py-2.5">Nilai</th>
                <th className="px-3 py-2.5">Peringatan</th>
                <th className="px-3 py-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
                    Memuat peserta...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
                    Belum ada peserta yang cocok dengan pencarian/filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const effStatus = row.is_disconnected ? "disconnected" : row.status;
                  return (
                    <tr key={row.id} className="border-b border-pmr-border/70 hover:bg-pmr-softred/30">
                      <td className="px-3 py-2.5 font-semibold text-pmr-charcoal whitespace-nowrap">
                        {row.full_name}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="capitalize">{row.identity_mode}</span> •{" "}
                        {row.identity_mode === "internal"
                          ? row.class_name || "-"
                          : row.school_name || "-"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full border font-semibold text-[11px] ${
                            effStatus === "exam"
                              ? "bg-pmr-softred text-pmr-darkred border-pmr-red"
                              : effStatus === "waiting"
                              ? "bg-amber-50 text-amber-800 border-amber-300"
                              : effStatus === "finished"
                              ? "bg-green-50 text-green-800 border-green-300"
                              : "bg-gray-100 text-gray-700 border-gray-300"
                          }`}
                        >
                          {STATUS_TEXT[effStatus] || effStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.is_online ? (
                          <span className="text-green-700 font-semibold">Online</span>
                        ) : (
                          <span className="text-amber-700 font-semibold">Offline</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.total_questions > 0
                          ? `${row.answered_count} / ${row.total_questions}`
                          : "-"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.status === "finished" ? (
                          <span className="font-bold text-pmr-darkred">
                            {row.total_score} / {row.max_score}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-[180px]">
                        {row.warning_count > 0 ? (
                          <div className="text-pmr-darkred font-semibold">
                            {row.warning_count}x
                            {row.last_warning && (
                              <p className="font-normal text-gray-600 truncate">
                                {row.last_warning}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">0</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canWarn && row.status !== "finished" && (
                            <button
                              type="button"
                              disabled={busyId === row.id}
                              onClick={() => handleWarn(row)}
                              className="px-2 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred font-semibold disabled:opacity-50"
                            >
                              Peringatan
                            </button>
                          )}

                          {canReset && row.status !== "finished" && (
                            <button
                              type="button"
                              disabled={busyId === row.id}
                              onClick={() => handleReset(row)}
                              className="px-2 py-1 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold disabled:opacity-50"
                            >
                              Reset Sesi
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              disabled={busyId === row.id}
                              onClick={() => handleDelete(row)}
                              className="px-2 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold disabled:opacity-50"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
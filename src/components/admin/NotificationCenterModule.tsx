"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AdminRole } from "@/types/admin";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  audience: "all" | "waiting" | "exam" | "specific";
  target_session_id: string | null;
  severity: "info" | "warning" | "urgent";
  is_active: boolean;
  created_at: string;
}

interface ActiveSessionOption {
  id: string;
  full_name: string;
  status: string;
}

interface NotificationCenterModuleProps {
  currentRole: AdminRole;
}

const AUDIENCE_LABELS: Record<string, string> = {
  all: "Semua Peserta Aktif",
  waiting: "Khusus Ruang Tunggu",
  exam: "Khusus Sedang Mengerjakan",
  specific: "Peserta Tertentu",
};

const SEVERITY_BADGE: Record<string, string> = {
  info: "bg-pmr-softred text-pmr-darkred border-pmr-border",
  warning: "bg-amber-50 text-amber-800 border-amber-300",
  urgent: "bg-red-50 text-red-800 border-red-300",
};

export default function NotificationCenterModule({
  currentRole,
}: NotificationCenterModuleProps) {
  const canSend = ["super_admin", "admin_ujian", "operator"].includes(currentRole);
  const canDelete = ["super_admin", "admin_ujian"].includes(currentRole);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<"all" | "waiting" | "exam" | "specific">("all");
  const [severity, setSeverity] = useState<"info" | "warning" | "urgent">("info");
  const [targetSessionId, setTargetSessionId] = useState("");
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/notifications", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal memuat notifikasi.");
      } else {
        setNotifications(data.notifications || []);
        setSessions(data.active_sessions || []);
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat memuat notifikasi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    if (!title.trim() || !message.trim()) {
      setErrorMsg("Judul dan isi pesan wajib diisi.");
      return;
    }

    if (audience === "specific" && !targetSessionId) {
      setErrorMsg("Pilih peserta tujuan terlebih dahulu.");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          message,
          audience,
          severity,
          target_session_id: audience === "specific" ? targetSessionId : null,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal mengirim notifikasi.");
      } else {
        setTitle("");
        setMessage("");
        setAudience("all");
        setSeverity("info");
        setTargetSessionId("");
        setInfoMsg("Notifikasi berhasil dikirim dan akan tampil pada layar peserta secara otomatis.");
        await loadData();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat mengirim notifikasi.");
    } finally {
      setSending(false);
    }
  };

  const handleToggleActive = async (item: NotificationItem) => {
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: !item.is_active }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal mengubah status notifikasi.");
      } else {
        setInfoMsg(
          !item.is_active
            ? "Notifikasi diaktifkan kembali."
            : "Notifikasi dinonaktifkan dari layar peserta."
        );
        await loadData();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan.");
    }
  };

  const handleDelete = async (item: NotificationItem) => {
    if (!window.confirm(`Hapus notifikasi "${item.title}"?`)) return;
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch(`/api/admin/notifications?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal menghapus notifikasi.");
      } else {
        setInfoMsg("Notifikasi berhasil dihapus.");
        await loadData();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menghapus.");
    }
  };

  return (
    <div className="space-y-5 text-xs">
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

      {canSend && (
        <form
          onSubmit={handleSend}
          className="rounded-2xl border border-pmr-border bg-white p-5 space-y-4 shadow-sm"
        >
          <div>
            <h3 className="text-sm font-bold text-pmr-charcoal">
              Kirim Pengumuman / Peringatan ke Peserta
            </h3>
            <p className="text-gray-500 text-xs mt-0.5">
              Pesan akan tampil otomatis di bagian atas layar peserta yang sedang di ruang tunggu atau mengerjakan ujian.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Audiens Tujuan</label>
              <select
                value={audience}
                onChange={(e) =>
                  setAudience(
                    e.target.value as "all" | "waiting" | "exam" | "specific"
                  )
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white"
              >
                <option value="all">Semua Peserta Aktif</option>
                <option value="waiting">Khusus Ruang Tunggu</option>
                <option value="exam">Khusus Sedang Mengerjakan</option>
                <option value="specific">Peserta Tertentu</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Tingkat Pesan</label>
              <select
                value={severity}
                onChange={(e) =>
                  setSeverity(e.target.value as "info" | "warning" | "urgent")
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white"
              >
                <option value="info">Info (Merah Muda Lembut)</option>
                <option value="warning">Peringatan (Kuning)</option>
                <option value="urgent">Mendesak (Merah)</option>
              </select>
            </div>

            {audience === "specific" && (
              <div>
                <label className="block font-semibold mb-1">Pilih Peserta</label>
                <select
                  value={targetSessionId}
                  onChange={(e) => setTargetSessionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white"
                >
                  <option value="">-- Pilih Peserta --</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Judul Singkat</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Waktu Tersisa 5 Menit"
                className="w-full px-3 py-2 rounded-xl border border-pmr-border"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold mb-1">Isi Pesan</label>
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tulis pesan untuk peserta..."
                className="w-full px-3 py-2 rounded-xl border border-pmr-border"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={sending}
            className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold disabled:opacity-60"
          >
            {sending ? "Mengirim..." : "Kirim Notifikasi Sekarang"}
          </button>
        </form>
      )}

      <div className="border border-pmr-border rounded-2xl bg-white overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-pmr-border flex items-center justify-between">
          <h3 className="font-bold text-pmr-charcoal">
            Riwayat Notifikasi ({notifications.length})
          </h3>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred font-semibold"
          >
            Muat Ulang
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
              <tr>
                <th className="px-3 py-2.5">Waktu</th>
                <th className="px-3 py-2.5">Judul &amp; Pesan</th>
                <th className="px-3 py-2.5">Audiens</th>
                <th className="px-3 py-2.5">Tingkat</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                    Memuat notifikasi...
                  </td>
                </tr>
              ) : notifications.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                    Belum ada notifikasi yang dibuat.
                  </td>
                </tr>
              ) : (
                notifications.map((n) => (
                  <tr key={n.id} className="border-b border-pmr-border/70">
                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-gray-500">
                      {new Date(n.created_at).toLocaleString("id-ID")}
                    </td>
                    <td className="px-3 py-2.5 max-w-md">
                      <p className="font-bold text-pmr-charcoal">{n.title}</p>
                      <p className="text-gray-600">{n.message}</p>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {AUDIENCE_LABELS[n.audience] || n.audience}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full border font-semibold text-[11px] uppercase ${
                          SEVERITY_BADGE[n.severity]
                        }`}
                      >
                        {n.severity}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {n.is_active ? "Aktif" : "Nonaktif"}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-1.5">
                        {canSend && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(n)}
                            className="px-2.5 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred font-semibold"
                          >
                            {n.is_active ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(n)}
                            className="px-2.5 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
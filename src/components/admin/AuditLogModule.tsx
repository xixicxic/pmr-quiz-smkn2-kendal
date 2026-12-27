"use client";

import React, { useCallback, useEffect, useState } from "react";

interface AuditRow {
  id: number;
  actor_type: string;
  actor_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

interface AuditLogModuleProps {
  initialLogs: AuditRow[];
}

export default function AuditLogModule({ initialLogs }: AuditLogModuleProps) {
  const [logs, setLogs] = useState<AuditRow[]>(initialLogs || []);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [search, setSearch] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSync, setLastSync] = useState("");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const params = new URLSearchParams();
      if (actorFilter) params.set("actor_type", actorFilter);
      if (search.trim()) params.set("search", search.trim());
      params.set("limit", "100");

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal memuat audit log.");
      } else {
        setLogs(data.logs || []);
        setLastSync(new Date().toLocaleTimeString("id-ID"));
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat memuat audit log.");
    } finally {
      setLoading(false);
    }
  }, [actorFilter, search]);

  useEffect(() => {
    const timer = setTimeout(loadLogs, 250);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      loadLogs();
    }, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadLogs]);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-3">
        <div>
          <h3 className="text-base font-bold text-pmr-charcoal">
            Audit Log Sistem
          </h3>
          <p className="text-gray-500 mt-0.5">
            Catatan seluruh aktivitas admin, peserta, dan sistem dari database Supabase.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 font-semibold text-pmr-charcoal cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-4 h-4 accent-[#D90429]"
            />
            Segarkan Otomatis (5 dtk)
          </label>
          <button
            type="button"
            onClick={loadLogs}
            className="px-3.5 py-2 rounded-xl border border-pmr-border bg-white hover:bg-pmr-softred text-pmr-darkred font-semibold"
          >
            Muat Ulang
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-pmr-darkred font-medium">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-pmr-softred/60 border border-pmr-border rounded-2xl p-4">
        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-pmr-border bg-white"
        >
          <option value="">Semua Aktor</option>
          <option value="admin">Admin</option>
          <option value="participant">Peserta</option>
          <option value="system">Sistem</option>
        </select>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari aksi, ID, atau detail..."
          className="md:col-span-2 px-3.5 py-2 rounded-xl border border-pmr-border bg-white"
        />

        <div className="flex items-center justify-end text-[11px] text-gray-600 font-semibold">
          {loading
            ? "Memuat..."
            : `Total tampil: ${logs.length} log${lastSync ? ` • sinkron ${lastSync}` : ""}`}
        </div>
      </div>

      <div className="overflow-x-auto border border-pmr-border rounded-2xl bg-white">
        <table className="w-full text-left">
          <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
            <tr>
              <th className="px-3 py-2.5">Waktu</th>
              <th className="px-3 py-2.5">Aktor</th>
              <th className="px-3 py-2.5">ID Aktor</th>
              <th className="px-3 py-2.5">Aksi</th>
              <th className="px-3 py-2.5">Detail</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  Tidak ada catatan audit yang cocok.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="border-b border-pmr-border/70 hover:bg-pmr-softred/30">
                  <td className="px-3 py-2.5 whitespace-nowrap text-gray-500">
                    {new Date(log.created_at).toLocaleString("id-ID")}
                  </td>
                  <td className="px-3 py-2.5 capitalize whitespace-nowrap font-semibold">
                    {log.actor_type}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                    {log.actor_id || "-"}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-pmr-darkred whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] break-all max-w-xl">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
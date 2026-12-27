"use client";

import React, { useEffect, useState } from "react";

export default function AdminSetupForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let aktif = true;
    const cekStatus = async () => {
      try {
        const res = await fetch("/api/admin/bootstrap", { cache: "no-store" });
        const data = await res.json();
        if (!aktif) return;

        if (data.error) {
          setError(`Gagal memeriksa status: ${data.error}`);
        } else if (data.adminCount > 0) {
          setInfo("Super Admin sudah ada. Anda akan diarahkan ke halaman login...");
          window.location.href = "/admin/login";
          return;
        }
      } catch {
        if (aktif) setError("Tidak dapat terhubung ke server.");
      } finally {
        if (aktif) setChecking(false);
      }
    };
    cekStatus();
    return () => {
      aktif = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak sama.");
      return;
    }

    if (password.length < 6) {
      setError("Password minimal 6 karakter.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, password }),
      });

      let data: { ok?: boolean; error?: string; message?: string } = {};
      try {
        data = await res.json();
      } catch {
        data = { ok: false, error: `Respons server tidak valid (kode ${res.status}).` };
      }

      if (!res.ok || !data.ok) {
        setError(data.error || `Gagal membuat Super Admin (kode ${res.status}).`);
        setLoading(false);
        return;
      }

      setInfo("Super Admin berhasil dibuat. Membuka halaman login...");
      window.location.href = "/admin/login";
    } catch {
      setError("Terjadi kesalahan jaringan saat menghubungi server.");
      setLoading(false);
    }
  };

  if (checking) {
    return (
      <main className="min-h-screen bg-white flex items-center justify-center px-4">
        <p className="text-sm text-gray-600">Memeriksa status admin di database...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-7 shadow-sm">
        <div className="text-center mb-6">
          <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
            Inisialisasi Admin Pertama
          </span>
          <h1 className="text-xl font-bold text-pmr-charcoal mt-3">
            Buat Akun Super Admin
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Halaman ini hanya bisa dipakai sekali saat database masih kosong.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Pembina PMR SMKN 2 Kendal"
              className="w-full px-4 py-2.5 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
              Email Admin
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@smkn2kendal.sch.id"
              className="w-full px-4 py-2.5 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
              Password (minimal 6 karakter)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Buat password admin"
              className="w-full px-4 py-2.5 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
              Ulangi Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password"
              className="w-full px-4 py-2.5 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
              required
            />
          </div>

          {info && (
            <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
              {info}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium whitespace-pre-wrap">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold text-sm transition-colors disabled:opacity-60"
          >
            {loading ? "Menyimpan Akun..." : "Buat Super Admin & Lanjut ke Login"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-pmr-border text-center">
          <a
            href="/admin/login"
            className="text-xs text-pmr-darkred font-semibold hover:underline"
          >
            Sudah pernah membuat admin? Coba halaman Login
          </a>
        </div>
      </div>
    </main>
  );
}
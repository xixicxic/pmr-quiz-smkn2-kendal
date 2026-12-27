"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function AdminLoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError("Email atau password salah.");
        setLoading(false);
        return;
      }

      const res = await fetch("/api/admin/me");
      const data = await res.json();

      if (!res.ok || !data.ok) {
        await supabase.auth.signOut();
        setError(data.error || "Akun tidak memiliki izin admin aktif.");
        setLoading(false);
        return;
      }

      window.location.href = "/admin";
    } catch {
      setError("Terjadi kesalahan jaringan.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-7 shadow-sm">
        <div className="text-center mb-6">
          <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
            PMR QUIZ SMKN 2 KENDAL
          </span>
          <h1 className="text-xl font-bold text-pmr-charcoal mt-3">
            Login Admin &amp; Petugas
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Gunakan email dan password admin yang terdaftar di Supabase.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password admin"
              className="w-full px-4 py-2.5 rounded-xl border border-pmr-border text-sm focus:outline-none focus:ring-2 focus:ring-pmr-red"
              required
            />
          </div>

          {error && (
            <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold text-sm transition-colors disabled:opacity-60"
          >
            {loading ? "Memeriksa Akun..." : "Masuk Dashboard Admin"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-pmr-border text-center">
          <a
            href="/"
            className="text-xs text-pmr-darkred font-semibold hover:underline"
          >
            ← Kembali ke Halaman Peserta
          </a>
        </div>
      </div>
    </main>
  );
}
import { unstable_noStore as noStore } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminLoginForm from "@/components/admin/AdminLoginForm";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminLoginPage() {
  noStore();

  const admin = createAdminClient();
  const { count, error } = await admin
    .from("admin_profiles")
    .select("*", { count: "exact", head: true });

  // Jika terjadi error database, JANGAN redirect ke setup.
  // Tampilkan form login dengan pesan peringatan agar tidak terjadi putaran redirect.
  if (error) {
    return (
      <main className="min-h-screen bg-white flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-7 shadow-sm">
          <h1 className="text-lg font-bold text-pmr-darkred">
            Gagal Memeriksa Status Admin
          </h1>
          <p className="text-xs text-gray-600 mt-2">
            Pesan error: <span className="font-mono">{error.message}</span>
          </p>
          <p className="text-xs text-gray-600 mt-2">
            Periksa koneksi Supabase dan jalankan ulang SQL GRANT di Supabase, lalu muat ulang halaman ini.
          </p>
        </div>
      </main>
    );
  }

  if ((count ?? 0) === 0) {
    redirect("/admin/setup");
  }

  return <AdminLoginForm />;
}
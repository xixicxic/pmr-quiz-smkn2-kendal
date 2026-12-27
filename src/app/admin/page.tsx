import { unstable_noStore as noStore } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminDashboard from "@/components/admin/AdminDashboard";
import type { AdminRole } from "@/types/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminPage() {
  noStore();

  const admin = createAdminClient();
  const supabase = createClient();

  // 1. Cek login terlebih dahulu
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    // Jika belum login, cek apakah admin sudah pernah dibuat
    const { count, error } = await admin
      .from("admin_profiles")
      .select("*", { count: "exact", head: true });

    if (!error && (count ?? 0) === 0) {
      redirect("/admin/setup");
    }
    redirect("/admin/login");
  }

  // 2. Ambil profil admin dari database
  const { data: profile, error: profileError } = await admin
    .from("admin_profiles")
    .select("id, email, full_name, role, is_active")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    const { count } = await admin
      .from("admin_profiles")
      .select("*", { count: "exact", head: true });

    if ((count ?? 0) === 0) {
      redirect("/admin/setup");
    }
    redirect("/admin/login");
  }

  // 3. Ambil izin peran, pengaturan, dan log audit
  const { data: permissions } = await admin
    .from("role_permissions")
    .select("module_id, can_view, can_edit")
    .eq("role", profile.role);

  const { data: settings } = await admin
    .from("system_settings")
    .select("participant_pin, identity_mode, exam_status, pin_max_attempts")
    .eq("id", 1)
    .single();

  const { data: auditLogs } = await admin
    .from("audit_logs")
    .select("id, actor_type, actor_id, action, details, created_at")
    .order("created_at", { ascending: false })
    .limit(30);

  return (
    <AdminDashboard
      initialProfile={{
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        role: profile.role as AdminRole,
        is_active: profile.is_active,
      }}
      initialPermissions={permissions ?? []}
      initialSettings={{
        participant_pin: settings?.participant_pin ?? "PMR2026",
        identity_mode:
          settings?.identity_mode === "external" ? "external" : "internal",
        exam_status: settings?.exam_status ?? "idle",
        pin_max_attempts: settings?.pin_max_attempts ?? 5,
      }}
      initialAuditLogs={auditLogs ?? []}
    />
  );
}
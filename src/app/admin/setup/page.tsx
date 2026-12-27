import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminSetupForm from "@/components/admin/AdminSetupForm";

export const dynamic = "force-dynamic";

export default async function AdminSetupPage() {
  const admin = createAdminClient();
  const { count } = await admin
    .from("admin_profiles")
    .select("*", { count: "exact", head: true });

  if ((count ?? 0) > 0) {
    redirect("/admin/login");
  }

  return <AdminSetupForm />;
}
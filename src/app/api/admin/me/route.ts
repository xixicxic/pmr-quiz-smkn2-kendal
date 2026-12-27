import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile, error: profileError } = await admin
      .from("admin_profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json(
        { ok: false, error: "Profil admin tidak ditemukan." },
        { status: 403 }
      );
    }

    if (!profile.is_active) {
      return NextResponse.json(
        { ok: false, error: "Akun admin dinonaktifkan." },
        { status: 403 }
      );
    }

    const { data: permissions } = await admin
      .from("role_permissions")
      .select("module_id, can_view, can_edit")
      .eq("role", profile.role);

    return NextResponse.json({
      ok: true,
      profile,
      permissions: permissions ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
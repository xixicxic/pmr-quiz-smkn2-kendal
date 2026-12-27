import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function getActiveAdmin() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("admin_profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  return { admin, profile };
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses." }, { status: 401 });
    }

    const { admin, profile } = ctx;
    if (!["super_admin", "admin_ujian"].includes(profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Peran Anda tidak boleh mengubah pengaturan ujian." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const participantPin = String(body.participant_pin || "").trim();
    const identityMode = body.identity_mode === "external" ? "external" : "internal";
    const pinMaxAttempts = Math.max(1, Number(body.pin_max_attempts || 5));

    if (participantPin.length < 4) {
      return NextResponse.json(
        { ok: false, error: "PIN peserta minimal 4 karakter." },
        { status: 400 }
      );
    }

    const { data: updated, error } = await admin
      .from("system_settings")
      .update({
        participant_pin: participantPin,
        identity_mode: identityMode,
        pin_max_attempts: pinMaxAttempts,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("participant_pin, identity_mode, exam_status, pin_max_attempts")
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    await admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: profile.id,
      action: "UPDATE_SYSTEM_SETTINGS",
      details: {
        identity_mode: identityMode,
        pin_max_attempts: pinMaxAttempts,
        pin_changed: true,
      },
    });

    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
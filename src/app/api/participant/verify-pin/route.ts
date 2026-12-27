import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const admin = createAdminClient();
    const body = await request.json();
    const pin = String(body.pin || "").trim();

    if (!pin) {
      return NextResponse.json({ ok: false, error: "PIN wajib diisi." }, { status: 400 });
    }

    const { data: settings, error: settingsError } = await admin
      .from("system_settings")
      .select("participant_pin, pin_expires_at, identity_mode, exam_status, pin_max_attempts")
      .eq("id", 1)
      .single();

    if (settingsError || !settings) {
      return NextResponse.json(
        { ok: false, error: "Pengaturan sistem belum tersedia." },
        { status: 500 }
      );
    }

    // Cek masa berlaku PIN
    if (settings.pin_expires_at && new Date(settings.pin_expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { ok: false, error: "Masa berlaku PIN sudah habis. Hubungi Admin." },
        { status: 400 }
      );
    }

    // Cek batas percobaan gagal dalam 15 menit terakhir
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count: failedCount } = await admin
      .from("login_attempts")
      .select("*", { count: "exact", head: true })
      .eq("identifier", "participant_global")
      .eq("attempt_type", "participant_pin")
      .eq("success", false)
      .gte("created_at", fifteenMinutesAgo);

    const maxAttempts = settings.pin_max_attempts || 5;
    if ((failedCount ?? 0) >= maxAttempts) {
      return NextResponse.json(
        {
          ok: false,
          error: `Terlalu banyak percobaan PIN salah (${maxAttempts}x). Coba lagi beberapa menit lagi atau hubungi Admin.`,
        },
        { status: 429 }
      );
    }

    const isMatch = pin.toUpperCase() === String(settings.participant_pin).trim().toUpperCase();

    await admin.from("login_attempts").insert({
      identifier: "participant_global",
      attempt_type: "participant_pin",
      success: isMatch,
    });

    if (!isMatch) {
      const remaining = Math.max(0, maxAttempts - ((failedCount ?? 0) + 1));
      return NextResponse.json(
        { ok: false, error: `PIN salah. Sisa percobaan: ${remaining}` },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      identity_mode: settings.identity_mode,
      exam_status: settings.exam_status,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
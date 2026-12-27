import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const admin = createAdminClient();
    const body = await request.json();

    const pin = String(body.pin || "").trim();
    const fullName = String(body.full_name || "").trim();
    const className = String(body.class_name || "").trim();
    const schoolName = String(body.school_name || "").trim();
    const deviceFingerprintRaw = String(body.device_fingerprint || "").trim();
    const deviceFingerprint =
      deviceFingerprintRaw.length > 0 && deviceFingerprintRaw.length <= 160
        ? deviceFingerprintRaw
        : `dev-${crypto.randomUUID()}`;

    if (!pin) {
      return NextResponse.json({ ok: false, error: "PIN wajib diisi." }, { status: 400 });
    }

    const { data: settings, error: settingsError } = await admin
      .from("system_settings")
      .select(
        "participant_pin, pin_expires_at, identity_mode, exam_status, active_exam_id"
      )
      .eq("id", 1)
      .single();

    if (settingsError || !settings) {
      return NextResponse.json(
        { ok: false, error: "Pengaturan sistem belum tersedia." },
        { status: 500 }
      );
    }

    if (settings.pin_expires_at && new Date(settings.pin_expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { ok: false, error: "Masa berlaku PIN sudah habis. Hubungi Admin." },
        { status: 400 }
      );
    }

    if (pin.toUpperCase() !== String(settings.participant_pin).trim().toUpperCase()) {
      return NextResponse.json({ ok: false, error: "PIN tidak valid." }, { status: 401 });
    }

    if (settings.exam_status === "ended") {
      return NextResponse.json(
        { ok: false, error: "Sesi ujian sudah berakhir. Pendaftaran peserta baru ditutup." },
        { status: 400 }
      );
    }

    const forcedMode =
      settings.identity_mode === "external" ? "external" : "internal";

    if (!fullName) {
      return NextResponse.json({ ok: false, error: "Nama lengkap wajib diisi." }, { status: 400 });
    }

    if (forcedMode === "internal" && !className) {
      return NextResponse.json({ ok: false, error: "Kelas wajib diisi untuk mode Internal." }, { status: 400 });
    }

    if (forcedMode === "external" && !schoolName) {
      return NextResponse.json({ ok: false, error: "Asal sekolah wajib diisi untuk mode Eksternal." }, { status: 400 });
    }

    const existingTokenHeader = request.headers.get("x-participant-token") || "";

    const { data: existingSessions } = await admin
      .from("participant_sessions")
      .select("id, session_token, status, warning_count")
      .eq("device_fingerprint", deviceFingerprint)
      .in("status", ["waiting", "exam"])
      .limit(1);

    const existing = existingSessions && existingSessions.length > 0 ? existingSessions[0] : null;

    if (existing) {
      if (existingTokenHeader && existingTokenHeader === existing.session_token) {
        return NextResponse.json({
          ok: true,
          restored: true,
          session_id: existing.id,
          session_token: existing.session_token,
          exam_status: settings.exam_status,
          active_exam_id: settings.active_exam_id,
          server_now: new Date().toISOString(),
        });
      }

      const nextWarn = Number(existing.warning_count || 0) + 1;
      await admin
        .from("participant_sessions")
        .update({
          warning_count: nextWarn,
          last_warning: "Percobaan sesi ganda terdeteksi dari perangkat yang sama.",
        })
        .eq("id", existing.id);

      await admin.from("audit_logs").insert({
        actor_type: "participant",
        actor_id: existing.id,
        action: "DUPLICATE_SESSION_ATTEMPT_BLOCKED",
        details: {
          device_fingerprint: deviceFingerprint,
          existing_status: existing.status,
        },
      });

      return NextResponse.json(
        {
          ok: false,
          error:
            "Perangkat ini masih memiliki sesi aktif (ruang tunggu / ujian). Muat ulang halaman peserta atau hubungi Admin untuk reset sesi.",
        },
        { status: 409 }
      );
    }

    const forwardedFor = request.headers.get("x-forwarded-for") || "";
    const ipAddress = forwardedFor.split(",")[0]?.trim() || null;

    const sessionToken = `${crypto.randomUUID()}-${crypto.randomUUID().slice(0, 8)}`;

    const { data: created, error: insertError } = await admin
      .from("participant_sessions")
      .insert({
        session_token: sessionToken,
        identity_mode: forcedMode,
        full_name: fullName,
        class_name: forcedMode === "internal" ? className : null,
        school_name: forcedMode === "external" ? schoolName : null,
        status: "waiting",
        device_fingerprint: deviceFingerprint,
        ip_address: ipAddress,
        exam_id: settings.active_exam_id || null,
        last_seen_at: new Date().toISOString(),
      })
      .select("id, session_token, full_name, identity_mode, class_name, school_name, status, exam_id")
      .single();

    if (insertError || !created) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Gagal mendaftarkan sesi peserta." },
        { status: 500 }
      );
    }

    await admin.from("audit_logs").insert({
      actor_type: "participant",
      actor_id: created.id,
      action: "PARTICIPANT_JOINED_WAITING_ROOM",
      details: {
        full_name: fullName,
        mode: forcedMode,
        exam_id: settings.active_exam_id || null,
      },
    });

    return NextResponse.json({
      ok: true,
      restored: false,
      session_id: created.id,
      session_token: created.session_token,
      session: created,
      exam_status: settings.exam_status,
      active_exam_id: settings.active_exam_id,
      server_now: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
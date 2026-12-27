import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function getAdmin(allowedRoles: string[]) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("admin_profiles")
    .select("id, role, is_active, full_name")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  if (!allowedRoles.includes(profile.role)) return null;
  return { admin, profile };
}

function hasMeaningfulAnswer(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.selected_keys) && obj.selected_keys.length > 0) return true;
  if (typeof obj.boolean_value === "boolean") return true;
  if (typeof obj.text_value === "string" && obj.text_value.trim() !== "") return true;
  return false;
}

export async function GET(request: Request) {
  try {
    const ctx = await getAdmin(["super_admin", "admin_ujian", "operator", "pemeriksa"]);
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login / tidak memiliki akses." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const statusFilter = (searchParams.get("status") || "").trim();

    const nowMs = Date.now();
    const { data: sessions, error } = await ctx.admin
      .from("participant_sessions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const rows = sessions ?? [];
    const sessionIds = rows.map((s) => String(s.id));

    const totalQMap = new Map<string, number>();
    const answeredMap = new Map<string, number>();

    if (sessionIds.length > 0) {
      const { data: psqRows } = await ctx.admin
        .from("participant_session_questions")
        .select("session_id")
        .in("session_id", sessionIds);

      for (const r of psqRows ?? []) {
        const sid = String(r.session_id);
        totalQMap.set(sid, (totalQMap.get(sid) || 0) + 1);
      }

      const { data: ansRows } = await ctx.admin
        .from("participant_answers")
        .select("session_id, answer_data")
        .in("session_id", sessionIds);

      for (const r of ansRows ?? []) {
        const sid = String(r.session_id);
        if (hasMeaningfulAnswer(r.answer_data)) {
          answeredMap.set(sid, (answeredMap.get(sid) || 0) + 1);
        }
      }
    }

    const enriched = rows
      .map((s) => {
        const sid = String(s.id);
        const lastSeenMs = new Date(String(s.last_seen_at)).getTime();
        const isOnline = nowMs - lastSeenMs <= 15000;
        const statusStr = String(s.status);
        const isDisconnected =
          (statusStr === "waiting" || statusStr === "exam") && !isOnline;

        return {
          ...s,
          total_score: Number(s.total_score || 0),
          max_score: Number(s.max_score || 0),
          warning_count: Number(s.warning_count || 0),
          answered_count: answeredMap.get(sid) || 0,
          total_questions: totalQMap.get(sid) || 0,
          is_online: isOnline,
          is_disconnected: isDisconnected,
        };
      })
      .filter((s) => {
        if (statusFilter) {
          if (statusFilter === "disconnected") {
            if (!s.is_disconnected) return false;
          } else if (statusFilter === "online") {
            if (!s.is_online) return false;
          } else if (s.status !== statusFilter) {
            return false;
          }
        }
        if (search) {
          const hay = `${s.full_name} ${s.class_name || ""} ${s.school_name || ""} ${s.id}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

    return NextResponse.json({
      ok: true,
      server_now: new Date(nowMs).toISOString(),
      sessions: enriched,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body.action || "");

    const isWarn = action === "warn_participant";
    const isDelete = action === "delete_session";

    const allowedRoles = isDelete
      ? ["super_admin", "admin_ujian"]
      : isWarn
      ? ["super_admin", "admin_ujian", "operator"]
      : ["super_admin", "admin_ujian", "operator"];

    const ctx = await getAdmin(allowedRoles);
    if (!ctx) {
      return NextResponse.json(
        { ok: false, error: "Tidak memiliki izin untuk aksi ini." },
        { status: 403 }
      );
    }

    const { admin, profile } = ctx;
    const sessionId = String(body.session_id || "").trim();
    if (!sessionId) {
      return NextResponse.json({ ok: false, error: "ID sesi peserta wajib diisi." }, { status: 400 });
    }

    const { data: target } = await admin
      .from("participant_sessions")
      .select("id, full_name, status, warning_count, device_fingerprint")
      .eq("id", sessionId)
      .single();

    if (!target) {
      return NextResponse.json({ ok: false, error: "Sesi peserta tidak ditemukan." }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    if (action === "warn_participant") {
      const message = String(body.message || "").trim();
      if (!message) {
        return NextResponse.json({ ok: false, error: "Pesan peringatan wajib diisi." }, { status: 400 });
      }

      const nextCount = Number(target.warning_count || 0) + 1;
      const { error } = await admin
        .from("participant_sessions")
        .update({ warning_count: nextCount, last_warning: message })
        .eq("id", sessionId);

      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "PARTICIPANT_WARNING",
        details: {
          session_id: sessionId,
          participant_name: target.full_name,
          message,
          warning_count: nextCount,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Peringatan dikirim ke ${target.full_name} (total ${nextCount}x).`,
      });
    }

    if (action === "reset_session") {
      if (target.status === "finished") {
        return NextResponse.json(
          { ok: false, error: "Sesi peserta ini sudah berstatus selesai." },
          { status: 400 }
        );
      }

      const { error } = await admin
        .from("participant_sessions")
        .update({
          status: "finished",
          finished_at: nowIso,
          total_score: 0,
          max_score: 0,
          grading_status: "auto_graded",
          last_warning:
            "Sesi direset oleh Admin (perangkat dibebaskan agar dapat mendaftar ulang).",
        })
        .eq("id", sessionId);

      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "RESET_PARTICIPANT_SESSION",
        details: {
          session_id: sessionId,
          participant_name: target.full_name,
          previous_status: target.status,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Sesi ${target.full_name} direset. Perangkat kini bebas untuk masuk ulang.`,
      });
    }

    if (action === "delete_session") {
      const { error } = await admin.from("participant_sessions").delete().eq("id", sessionId);
      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }

      await admin.from("audit_logs").insert({
        actor_type: "admin",
        actor_id: profile.id,
        action: "DELETE_PARTICIPANT_SESSION",
        details: {
          session_id: sessionId,
          participant_name: target.full_name,
        },
      });

      return NextResponse.json({ ok: true, message: `Sesi ${target.full_name} dihapus permanen.` });
    }

    return NextResponse.json({ ok: false, error: "Aksi tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
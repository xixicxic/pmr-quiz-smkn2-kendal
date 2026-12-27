import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const VALID_TYPES = [
  "multiple_choice",
  "multiple_choice_complex",
  "true_false",
  "short_answer",
  "essay",
  "case_study",
  "image_based",
  "media_based",
];

const VALID_DIFFICULTIES = ["mudah", "sedang", "sulit"];

interface ImportItem {
  type: string;
  category?: string;
  difficulty?: string;
  question_text: string;
  case_context?: string;
  media_type?: string | null;
  media_url?: string | null;
  options?: { key: string; text: string; is_correct: boolean }[];
  answer_data?: Record<string, unknown>;
  explanation?: string | null;
  default_points?: number;
  status?: "draft" | "active";
}

export async function POST(request: Request) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("admin_profiles")
      .select("id, role, is_active")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.is_active) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses." }, { status: 403 });
    }

    if (!["super_admin", "admin_ujian", "pemeriksa"].includes(profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Peran Anda tidak boleh mengimpor soal." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const items: ImportItem[] = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Tidak ada soal yang siap disimpan." },
        { status: 400 }
      );
    }

    const rowsToInsert = [];
    const nowTs = Date.now();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (!VALID_TYPES.includes(item.type)) {
        return NextResponse.json(
          { ok: false, error: `Soal ke-${i + 1}: tipe soal tidak valid (${item.type}).` },
          { status: 400 }
        );
      }

      if (!item.question_text || !item.question_text.trim()) {
        return NextResponse.json(
          { ok: false, error: `Soal ke-${i + 1}: teks soal wajib diisi.` },
          { status: 400 }
        );
      }

      const difficulty = VALID_DIFFICULTIES.includes(String(item.difficulty))
        ? String(item.difficulty)
        : "sedang";

      const options = Array.isArray(item.options) ? item.options : [];
      const needsReview =
        item.answer_data && typeof item.answer_data === "object"
          ? Boolean((item.answer_data as Record<string, unknown>).needs_review)
          : false;

      const status =
        needsReview || item.status === "draft" ? "draft" : "active";

      const code = `Q-IMP-${nowTs.toString().slice(-6)}-${i + 1}-${Math.floor(
        Math.random() * 90 + 10
      )}`;

      rowsToInsert.push({
        code,
        type: item.type,
        category: item.category?.trim() || "Umum",
        difficulty,
        question_text: item.question_text.trim(),
        case_context: item.case_context?.trim() || null,
        media_type: item.media_type || null,
        media_url: item.media_url?.trim() || null,
        options,
        answer_data:
          item.answer_data && typeof item.answer_data === "object"
            ? item.answer_data
            : {},
        explanation: item.explanation?.trim() || null,
        default_points: Math.max(1, Number(item.default_points || 10)),
        status,
        version: 1,
        created_by: profile.id,
      });
    }

    const { data: inserted, error: insertError } = await admin
      .from("questions")
      .insert(rowsToInsert)
      .select("*");

    if (insertError || !inserted) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Gagal menyimpan soal hasil impor." },
        { status: 500 }
      );
    }

    const versionsToInsert = inserted.map((q) => ({
      question_id: q.id,
      version: 1,
      snapshot: q,
      changed_by: profile.id,
      change_note: "Impor massal (Excel / Dokumen)",
    }));

    await admin.from("question_versions").insert(versionsToInsert);

    await admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: profile.id,
      action: "IMPORT_QUESTIONS",
      details: {
        total_imported: inserted.length,
        draft_count: inserted.filter((q) => q.status === "draft").length,
        active_count: inserted.filter((q) => q.status === "active").length,
      },
    });

    return NextResponse.json({
      ok: true,
      insertedCount: inserted.length,
      questions: inserted,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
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
    .select("id, role, is_active")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  return { admin, profile };
}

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

export async function GET(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const type = searchParams.get("type") || "";
    const category = searchParams.get("category") || "";
    const difficulty = searchParams.get("difficulty") || "";
    const status = searchParams.get("status") || "";

    let query = ctx.admin
      .from("questions")
      .select("*")
      .order("created_at", { ascending: false });

    if (type) query = query.eq("type", type);
    if (category) query = query.eq("category", category);
    if (difficulty) query = query.eq("difficulty", difficulty);
    if (status) query = query.eq("status", status);
    if (search) {
      query = query.or(
        `question_text.ilike.%${search}%,code.ilike.%${search}%,category.ilike.%${search}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, questions: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getActiveAdmin();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    }

    if (!["super_admin", "admin_ujian", "pemeriksa"].includes(ctx.profile.role)) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki izin membuat soal." }, { status: 403 });
    }

    const body = await request.json();
    const type = String(body.type || "");
    const category = String(body.category || "Umum").trim();
    const difficulty = String(body.difficulty || "sedang");
    const questionText = String(body.question_text || "").trim();
    const caseContext = String(body.case_context || "").trim();
    const mediaType = body.media_type ? String(body.media_type) : null;
    const mediaUrl = String(body.media_url || "").trim();
    const explanation = String(body.explanation || "").trim();
    const defaultPoints = Math.max(1, Number(body.default_points || 10));
    const status = String(body.status || "active");
    const options = Array.isArray(body.options) ? body.options : [];
    const answerData = body.answer_data && typeof body.answer_data === "object" ? body.answer_data : {};

    if (!VALID_TYPES.includes(type)) {
      return NextResponse.json({ ok: false, error: "Jenis soal tidak valid." }, { status: 400 });
    }

    if (!questionText) {
      return NextResponse.json({ ok: false, error: "Teks pertanyaan wajib diisi." }, { status: 400 });
    }

    if (
      ["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(type)
    ) {
      if (!Array.isArray(options) || options.length < 2) {
        return NextResponse.json(
          { ok: false, error: "Soal pilihan wajib memiliki minimal 2 opsi jawaban." },
          { status: 400 }
        );
      }
      const hasCorrect = options.some((o: { is_correct?: boolean }) => o.is_correct);
      if (!hasCorrect) {
        return NextResponse.json(
          { ok: false, error: "Tandai minimal 1 opsi sebagai kunci jawaban benar." },
          { status: 400 }
        );
      }
    }

    if (["image_based"].includes(type) && !mediaUrl) {
      return NextResponse.json({ ok: false, error: "URL gambar wajib diisi untuk Soal Bergambar." }, { status: 400 });
    }

    if (["media_based"].includes(type) && !mediaUrl) {
      return NextResponse.json({ ok: false, error: "URL video/audio wajib diisi untuk Soal Media." }, { status: 400 });
    }

    const code = `Q-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

    const payload = {
      code,
      type,
      category: category || "Umum",
      difficulty,
      question_text: questionText,
      case_context: caseContext || null,
      media_type:
        type === "image_based"
          ? "image"
          : type === "media_based"
          ? mediaType === "audio"
            ? "audio"
            : "video"
          : null,
      media_url: mediaUrl || null,
      options,
      answer_data: answerData,
      explanation: explanation || null,
      default_points: defaultPoints,
      status,
      version: 1,
      created_by: ctx.profile.id,
    };

    const { data: created, error: insertError } = await ctx.admin
      .from("questions")
      .insert(payload)
      .select("*")
      .single();

    if (insertError || !created) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Gagal menyimpan soal." },
        { status: 500 }
      );
    }

    await ctx.admin.from("question_versions").insert({
      question_id: created.id,
      version: 1,
      snapshot: created,
      changed_by: ctx.profile.id,
      change_note: "Versi awal saat soal dibuat",
    });

    await ctx.admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: ctx.profile.id,
      action: "CREATE_QUESTION",
      details: { question_id: created.id, code: created.code, type: created.type },
    });

    return NextResponse.json({ ok: true, question: created });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
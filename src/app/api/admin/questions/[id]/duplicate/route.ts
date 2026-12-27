import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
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
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses." }, { status: 401 });
    }

    const { data: source, error: getError } = await admin
      .from("questions")
      .select("*")
      .eq("id", params.id)
      .single();

    if (getError || !source) {
      return NextResponse.json({ ok: false, error: "Soal sumber tidak ditemukan." }, { status: 404 });
    }

    const newCode = `${source.code}-COPY-${Date.now().toString().slice(-4)}`;

    const { data: duplicated, error: dupError } = await admin
      .from("questions")
      .insert({
        code: newCode,
        type: source.type,
        category: source.category,
        difficulty: source.difficulty,
        question_text: source.question_text,
        case_context: source.case_context,
        media_type: source.media_type,
        media_url: source.media_url,
        options: source.options,
        answer_data: source.answer_data,
        explanation: source.explanation,
        default_points: source.default_points,
        status: "draft",
        version: 1,
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (dupError || !duplicated) {
      return NextResponse.json(
        { ok: false, error: dupError?.message || "Gagal menduplikat soal." },
        { status: 500 }
      );
    }

    await admin.from("question_versions").insert({
      question_id: duplicated.id,
      version: 1,
      snapshot: duplicated,
      changed_by: profile.id,
      change_note: `Duplikat dari ${source.code}`,
    });

    return NextResponse.json({ ok: true, question: duplicated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
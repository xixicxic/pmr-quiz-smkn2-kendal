import { NextResponse } from "next/server";
import { createRequire } from "node:module";
import mammoth from "mammoth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

interface ParsedDocDraft {
  row_number: number;
  type: string;
  category: string;
  difficulty: string;
  question_text: string;
  case_context: string;
  media_url: string;
  options: { key: string; text: string; is_correct: boolean }[];
  kunci_raw: string;
  rubric: string;
  max_score: number;
  default_points: number;
  explanation: string;
  needs_review: boolean;
}

function parseTextToDrafts(rawText: string): ParsedDocDraft[] {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];

  const lines = normalized.split("\n");
  const blocks: { num: number; lines: string[] }[] = [];
  let current: { num: number; lines: string[] } | null = null;

  for (const line of lines) {
    const matchNum = line.match(/^\s*(\d+)[\.\)]\s+(.*)/);
    if (matchNum) {
      if (current) blocks.push(current);
      current = { num: Number(matchNum[1]), lines: [matchNum[2]] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  if (blocks.length === 0) {
    blocks.push({ num: 1, lines });
  }

  return blocks.map((block, index) => {
    const questionLines: string[] = [];
    const options: { key: string; text: string; is_correct: boolean }[] = [];
    let kunciRaw = "";
    let category = "Umum";
    let difficulty = "sedang";
    let points = 10;
    let rubric = "";
    let mediaUrl = "";
    let caseContext = "";
    let explanation = "";

    for (const rawLine of block.lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const optMatch = line.match(/^([A-Ea-e])[\.\)]\s+(.+)/);
      if (optMatch) {
        options.push({
          key: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
          is_correct: false,
        });
        continue;
      }

      const kunciMatch = line.match(/^(Kunci|Jawaban)\s*[:=]\s*(.+)/i);
      if (kunciMatch) {
        kunciRaw = kunciMatch[2].trim();
        continue;
      }

      const katMatch = line.match(/^Kategori\s*[:=]\s*(.+)/i);
      if (katMatch) {
        category = katMatch[1].trim();
        continue;
      }

      const difMatch = line.match(/^(Kesulitan|Tingkat)\s*[:=]\s*(.+)/i);
      if (difMatch) {
        const val = difMatch[2].trim().toLowerCase();
        difficulty = ["mudah", "sedang", "sulit"].includes(val) ? val : "sedang";
        continue;
      }

      const poinMatch = line.match(/^Poin\s*[:=]\s*(\d+)/i);
      if (poinMatch) {
        points = Math.max(1, Number(poinMatch[1]));
        continue;
      }

      const rubrikMatch = line.match(/^(Rubrik|Pedoman)\s*[:=]\s*(.+)/i);
      if (rubrikMatch) {
        rubric = rubrikMatch[2].trim();
        continue;
      }

      const mediaMatch = line.match(/^(Media|URL)\s*[:=]\s*(.+)/i);
      if (mediaMatch) {
        mediaUrl = mediaMatch[2].trim();
        continue;
      }

      const kasusMatch = line.match(/^Kasus\s*[:=]\s*(.+)/i);
      if (kasusMatch) {
        caseContext = kasusMatch[1].trim();
        continue;
      }

      const pembahasanMatch = line.match(/^(Pembahasan|Penjelasan)\s*[:=]\s*(.+)/i);
      if (pembahasanMatch) {
        explanation = pembahasanMatch[2].trim();
        continue;
      }

      if (options.length === 0) {
        questionLines.push(line);
      } else {
        const lastOpt = options[options.length - 1];
        lastOpt.text = `${lastOpt.text} ${line}`.trim();
      }
    }

    const questionText =
      questionLines.join(" ").trim() ||
      "(Teks soal belum terbaca, mohon lengkapi manual)";
    const upperKunci = kunciRaw.toUpperCase();

    let type = "essay";
    if (options.length >= 2) {
      const isMulti = /[,;]/.test(kunciRaw);
      const isImage = /\.(png|jpg|jpeg|webp|gif)(\?.*)?$/i.test(mediaUrl);
      const isMedia = /\.(mp4|webm|mp3|wav|ogg)(\?.*)?$/i.test(mediaUrl);
      if (isImage) type = "image_based";
      else if (isMedia) type = "media_based";
      else if (isMulti) type = "multiple_choice_complex";
      else type = "multiple_choice";
    } else if (upperKunci === "BENAR" || upperKunci === "SALAH") {
      type = "true_false";
    } else if (kunciRaw && !/[,;]/.test(kunciRaw)) {
      type = "short_answer";
    } else if (caseContext) {
      type = "case_study";
    }

    if (
      ["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(
        type
      ) &&
      kunciRaw
    ) {
      const keys = kunciRaw
        .split(/[,;]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      for (const opt of options) {
        opt.is_correct = keys.includes(opt.key);
      }
    }

    return {
      row_number: index + 1,
      type,
      category,
      difficulty,
      question_text: questionText,
      case_context: caseContext,
      media_url: mediaUrl,
      options,
      kunci_raw: kunciRaw,
      rubric,
      max_score: points,
      default_points: points,
      explanation,
      needs_review: !kunciRaw,
    };
  });
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  // Memuat pdf-parse secara dinamis agar Webpack tidak memprosesnya saat build
  const nodeRequire = createRequire(process.cwd() + "/package.json");
  const moduleName = "pdf-" + "parse";
  const pdfMod = nodeRequire(moduleName);

  // Muat worker jika tersedia (membantu mengatasi DOMMatrix di Vercel)
  try {
    nodeRequire("pdf-parse/worker");
  } catch {
    // Jika worker tidak ada, lanjutkan saja
  }

  // API pdf-parse v2: class PDFParse
  if (pdfMod && typeof pdfMod.PDFParse === "function") {
    const parser = new pdfMod.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result?.text || "";
    } finally {
      if (typeof parser.destroy === "function") {
        await parser.destroy();
      }
    }
  }

  // API pdf-parse v1: function
  const fn =
    typeof pdfMod === "function"
      ? pdfMod
      : typeof pdfMod?.default === "function"
      ? pdfMod.default
      : null;

  if (fn) {
    const result = await fn(buffer);
    return result?.text || "";
  }

  throw new Error(
    "Pustaka pdf-parse tidak dikenali. Gunakan file .docx atau tempel teks manual."
  );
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
      return NextResponse.json(
        { ok: false, error: "Tidak memiliki akses." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "File dokumen wajib diunggah." },
        { status: 400 }
      );
    }

    const lowerName = file.name.toLowerCase();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let extractedText = "";
    let sourceType = "";

    if (lowerName.endsWith(".docx")) {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = result.value || "";
      sourceType = "Word (.docx)";
    } else if (lowerName.endsWith(".pdf")) {
      extractedText = await extractPdfText(buffer);
      sourceType = "PDF Teks";
    } else {
      return NextResponse.json(
        {
          ok: false,
          error: "Format tidak didukung. Gunakan .docx atau .pdf berbasis teks.",
        },
        { status: 400 }
      );
    }

    if (!extractedText.trim()) {
      return NextResponse.json({
        ok: true,
        source_type: sourceType,
        drafts: [],
        note: "Teks dokumen kosong. Kemungkinan file hasil pindai/gambar (scan).",
      });
    }

    const drafts = parseTextToDrafts(extractedText);

    return NextResponse.json({
      ok: true,
      source_type: sourceType,
      drafts,
      note: "Teks berhasil diekstrak. Kunci jawaban tidak ditebak; admin wajib memeriksa.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Gagal membaca dokumen",
      },
      { status: 500 }
    );
  }
}
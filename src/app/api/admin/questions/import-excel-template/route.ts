import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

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
    const { data: profile } = await admin
      .from("admin_profiles")
      .select("id, is_active")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.is_active) {
      return NextResponse.json({ ok: false, error: "Tidak memiliki akses." }, { status: 403 });
    }

    const headers = [
      "tipe_soal",
      "kategori",
      "kesulitan",
      "teks_soal",
      "konteks_kasus",
      "media_url",
      "opsi_a",
      "opsi_b",
      "opsi_c",
      "opsi_d",
      "kunci_jawaban",
      "rubrik",
      "skor_maks",
      "poin",
      "pembahasan",
    ];

    const sampleRow = {
      tipe_soal: "multiple_choice",
      kategori: "Kepemimpinan",
      kesulitan: "sedang",
      teks_soal: "Contoh soal pilihan ganda tentang materi PMR...",
      konteks_kasus: "",
      media_url: "",
      opsi_a: "Pilihan jawaban A",
      opsi_b: "Pilihan jawaban B",
      opsi_c: "Pilihan jawaban C",
      opsi_d: "Pilihan jawaban D",
      kunci_jawaban: "A",
      rubrik: "",
      skor_maks: 10,
      poin: 10,
      pembahasan: "Penjelasan singkat kunci jawaban.",
    };

    const ws = XLSX.utils.json_to_sheet([sampleRow], { header: headers });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Soal");

    const instructionRows = [
      ["PETUNJUK PENGISIAN TEMPLATE IMPORT SOAL PMR"],
      ["1. Jangan mengubah nama kolom pada baris pertama."],
      [
        "2. tipe_soal yang valid: multiple_choice, multiple_choice_complex, true_false, short_answer, essay, case_study, image_based, media_based",
      ],
      ["3. kesulitan yang valid: mudah, sedang, sulit"],
      [
        "4. kunci_jawaban: PG = 1 huruf (A/B/C/D); PG Kompleks = pisahkan koma (A,C); Benar/Salah = BENAR atau SALAH; Isian Singkat = pisahkan koma (WIRA, Wira)",
      ],
      [
        "5. Soal image_based dan media_based wajib mengisi media_url (contoh: /images/contoh.png atau /videos/intro.mp4 atau https://...)",
      ],
      [
        "6. Hapus baris contoh sebelum mengunggah jika tidak ingin soal contoh ikut masuk.",
      ],
    ];
    const wsInfo = XLSX.utils.aoa_to_sheet(instructionRows);
    XLSX.utils.book_append_sheet(wb, wsInfo, "Petunjuk");

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="template-import-soal-pmr.xlsx"',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan server" },
      { status: 500 }
    );
  }
}
"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import type { AdminRole } from "@/types/admin";
import type {
  QuestionDifficulty,
  QuestionOption,
  QuestionType,
} from "@/types/question";
import { QUESTION_TYPE_LABELS } from "@/types/question";

interface QuestionImportModuleProps {
  currentRole: AdminRole;
  onImported: () => Promise<void> | void;
}

interface ValidExcelRow {
  rowNumber: number;
  type: QuestionType;
  category: string;
  difficulty: QuestionDifficulty;
  question_text: string;
  case_context: string;
  media_type: "image" | "video" | "audio" | null;
  media_url: string;
  options: QuestionOption[];
  answer_data: Record<string, unknown>;
  explanation: string;
  default_points: number;
}

interface RowError {
  rowNumber: number;
  messages: string[];
}

interface DocDraft {
  row_number: number;
  type: QuestionType;
  category: string;
  difficulty: QuestionDifficulty;
  question_text: string;
  case_context: string;
  media_url: string;
  options: QuestionOption[];
  kunci_raw: string;
  rubric: string;
  max_score: number;
  default_points: number;
  explanation: string;
  needs_review: boolean;
}

export default function QuestionImportModule({
  currentRole,
  onImported,
}: QuestionImportModuleProps) {
  const [tab, setTab] = useState<"excel" | "doc">("excel");
  const canImport = ["super_admin", "admin_ujian", "pemeriksa"].includes(currentRole);

  // State Excel
  const [excelFileName, setExcelFileName] = useState("");
  const [validRows, setValidRows] = useState<ValidExcelRow[]>([]);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [excelParsing, setExcelParsing] = useState(false);
  const [excelSaving, setExcelSaving] = useState(false);
  const [excelMsg, setExcelMsg] = useState("");
  const [excelErr, setExcelErr] = useState("");

  // State Dokumen (Word/PDF)
  const [docFileName, setDocFileName] = useState("");
  const [docExtracting, setDocExtracting] = useState(false);
  const [docDrafts, setDocDrafts] = useState<DocDraft[]>([]);
  const [docNote, setDocNote] = useState("");
  const [docSaving, setDocSaving] = useState(false);
  const [docMsg, setDocMsg] = useState("");
  const [docErr, setDocErr] = useState("");

  if (!canImport) {
    return (
      <div className="rounded-xl bg-pmr-softred border border-pmr-border p-4 text-xs text-pmr-darkred font-medium">
        Peran {currentRole} tidak memiliki izin untuk mengimpor soal.
      </div>
    );
  }

  // ================= UNDUH TEMPLATE EXCEL =================
  const handleDownloadTemplate = async () => {
    setExcelErr("");
    try {
      const res = await fetch("/api/admin/questions/import-excel-template");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setExcelErr(data.error || "Gagal mengunduh template Excel.");
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "template-import-soal-pmr.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setExcelErr("Kesalahan jaringan saat mengunduh template.");
    }
  };

  // ================= VALIDASI 1 BARIS EXCEL =================
  const parseAndValidateExcelRow = (
    raw: Record<string, unknown>,
    rowNumber: number
  ): { ok: true; row: ValidExcelRow } | { ok: false; errors: string[] } => {
    const errors: string[] = [];

    const rawType = String(raw.tipe_soal || "").trim().toLowerCase();
    if (!rawType || !(rawType in QUESTION_TYPE_LABELS)) {
      errors.push(`tipe_soal tidak valid ("${rawType}")`);
    }
    const type = rawType as QuestionType;

    const questionText = String(raw.teks_soal || "").trim();
    if (!questionText) {
      errors.push("teks_soal wajib diisi");
    }

    const rawDiff = String(raw.kesulitan || "sedang").trim().toLowerCase();
    const difficulty: QuestionDifficulty = ["mudah", "sedang", "sulit"].includes(rawDiff)
      ? (rawDiff as QuestionDifficulty)
      : "sedang";

    const category = String(raw.kategori || "Umum").trim() || "Umum";
    const caseContext = String(raw.konteks_kasus || "").trim();
    const mediaUrl = String(raw.media_url || "").trim();
    const kunciRaw = String(raw.kunci_jawaban || "").trim();
    const rubric = String(raw.rubrik || "").trim();
    const explanation = String(raw.pembahasan || "").trim();
    const points = Math.max(1, Number(raw.poin || 10) || 10);
    const maxScore = Math.max(1, Number(raw.skor_maks || points) || points);

    const optionEntries: [string, string][] = [
      ["A", String(raw.opsi_a || "").trim()],
      ["B", String(raw.opsi_b || "").trim()],
      ["C", String(raw.opsi_c || "").trim()],
      ["D", String(raw.opsi_d || "").trim()],
    ];

    const filledOptions = optionEntries.filter(([, text]) => text !== "");
    const options: QuestionOption[] = filledOptions.map(([key, text]) => ({
      key,
      text,
      is_correct: false,
    }));

    const answerData: Record<string, unknown> = {};

    if (["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(type)) {
      if (options.length < 2) {
        errors.push("minimal 2 opsi jawaban (opsi_a, opsi_b, dst) harus diisi");
      }
      if (!mediaUrl && (type === "image_based" || type === "media_based")) {
        errors.push("media_url wajib diisi untuk soal bergambar / video-audio");
      }

      const keys = kunciRaw
        .split(/[,;]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      if (keys.length === 0) {
        errors.push("kunci_jawaban wajib diisi (contoh: A atau A,C)");
      } else if (type !== "multiple_choice_complex" && keys.length !== 1) {
        errors.push("untuk pilihan ganda tunggal, kunci_jawaban harus 1 huruf");
      }

      const availableKeys = options.map((o) => o.key);
      for (const k of keys) {
        if (!availableKeys.includes(k)) {
          errors.push(`kunci_jawaban "${k}" tidak ada di opsi yang terisi`);
        }
      }
      for (const opt of options) {
        opt.is_correct = keys.includes(opt.key);
      }
    } else if (type === "true_false") {
      const upper = kunciRaw.toUpperCase();
      if (upper !== "BENAR" && upper !== "SALAH") {
        errors.push("untuk true_false, kunci_jawaban harus BENAR atau SALAH");
      } else {
        answerData.true_false_answer = upper === "BENAR";
      }
    } else if (type === "short_answer") {
      const accepted = kunciRaw
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) {
        errors.push("kunci_jawaban wajib diisi untuk isian singkat");
      }
      answerData.accepted_answers = accepted;
    } else if (type === "essay" || type === "case_study") {
      answerData.rubric = rubric;
      answerData.max_score = maxScore;
      if (type === "case_study") {
        answerData.answer_format = "Uraian studi kasus";
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }

    const mediaType: "image" | "video" | "audio" | null =
      type === "image_based" ? "image" : type === "media_based" ? "video" : null;

    return {
      ok: true,
      row: {
        rowNumber,
        type,
        category,
        difficulty,
        question_text: questionText,
        case_context: caseContext,
        media_type: mediaType,
        media_url: mediaUrl,
        options,
        answer_data: answerData,
        explanation,
        default_points: points,
      },
    };
  };

  // ================= BACA FILE EXCEL =================
  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setExcelMsg("");
    setExcelErr("");
    setValidRows([]);
    setRowErrors([]);

    const file = e.target.files?.[0];
    if (!file) return;
    setExcelFileName(file.name);
    setExcelParsing(true);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
      });

      if (rawRows.length === 0) {
        setExcelErr("File Excel kosong atau tidak memiliki baris data.");
        setExcelParsing(false);
        return;
      }

      const valid: ValidExcelRow[] = [];
      const errs: RowError[] = [];

      rawRows.forEach((raw, idx) => {
        const excelRowNumber = idx + 2; // Baris 1 adalah header
        const res = parseAndValidateExcelRow(raw, excelRowNumber);
        if (res.ok) {
          valid.push(res.row);
        } else {
          errs.push({ rowNumber: excelRowNumber, messages: res.errors });
        }
      });

      setValidRows(valid);
      setRowErrors(errs);
    } catch {
      setExcelErr("Gagal membaca file Excel. Pastikan format .xlsx / .xls benar.");
    } finally {
      setExcelParsing(false);
    }
  };

  // ================= KONFIRMASI SIMPAN EXCEL =================
  const handleConfirmExcelImport = async () => {
    if (validRows.length === 0) return;
    setExcelSaving(true);
    setExcelMsg("");
    setExcelErr("");

    try {
      const payload = {
        items: validRows.map((r) => ({
          type: r.type,
          category: r.category,
          difficulty: r.difficulty,
          question_text: r.question_text,
          case_context: r.case_context,
          media_type: r.media_type,
          media_url: r.media_url,
          options: r.options,
          answer_data: r.answer_data,
          explanation: r.explanation,
          default_points: r.default_points,
          status: "active",
        })),
      };

      const res = await fetch("/api/admin/questions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setExcelErr(data.error || "Gagal menyimpan hasil impor Excel.");
      } else {
        setExcelMsg(`${data.insertedCount} soal dari Excel berhasil dimasukkan ke Bank Soal.`);
        setValidRows([]);
        setRowErrors([]);
        setExcelFileName("");
        await onImported();
      }
    } catch {
      setExcelErr("Terjadi kesalahan jaringan saat menyimpan impor Excel.");
    } finally {
      setExcelSaving(false);
    }
  };

  // ================= EKSTRAKSI FILE WORD / PDF =================
  const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setDocMsg("");
    setDocErr("");
    setDocDrafts([]);
    setDocNote("");

    const file = e.target.files?.[0];
    if (!file) return;
    setDocFileName(file.name);
    setDocExtracting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/admin/questions/import-doc", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setDocErr(data.error || "Gagal mengekstrak dokumen.");
      } else {
        const drafts: DocDraft[] = (data.drafts || []).map((d: Record<string, unknown>) => ({
          row_number: Number(d.row_number || 1),
          type: (d.type as QuestionType) || "essay",
          category: String(d.category || "Umum"),
          difficulty: (d.difficulty as QuestionDifficulty) || "sedang",
          question_text: String(d.question_text || ""),
          case_context: String(d.case_context || ""),
          media_url: String(d.media_url || ""),
          options: Array.isArray(d.options) ? (d.options as QuestionOption[]) : [],
          kunci_raw: String(d.kunci_raw || ""),
          rubric: String(d.rubric || ""),
          max_score: Number(d.max_score || 10),
          default_points: Number(d.default_points || 10),
          explanation: String(d.explanation || ""),
          needs_review: Boolean(d.needs_review),
        }));
        setDocDrafts(drafts);
        setDocNote(data.note || "");
      }
    } catch {
      setDocErr("Kesalahan jaringan saat mengunggah dokumen.");
    } finally {
      setDocExtracting(false);
    }
  };

  const updateDocDraft = (idx: number, patch: Partial<DocDraft>) => {
    setDocDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  // ================= KONFIRMASI SIMPAN DRAFT DOKUMEN =================
  const handleConfirmDocImport = async () => {
    if (docDrafts.length === 0) return;
    setDocSaving(true);
    setDocMsg("");
    setDocErr("");

    try {
      const items = docDrafts.map((d) => {
        const answerData: Record<string, unknown> = {
          needs_review: d.needs_review || !d.kunci_raw.trim(),
          source: "word_pdf_import",
        };

        if (d.type === "true_false") {
          const upper = d.kunci_raw.trim().toUpperCase();
          if (upper === "BENAR" || upper === "SALAH") {
            answerData.true_false_answer = upper === "BENAR";
          }
        } else if (d.type === "short_answer") {
          answerData.accepted_answers = d.kunci_raw
            .split(/[,;|]/)
            .map((s) => s.trim())
            .filter(Boolean);
        } else if (d.type === "essay" || d.type === "case_study") {
          answerData.rubric = d.rubric;
          answerData.max_score = d.max_score;
          if (d.type === "case_study") {
            answerData.answer_format = "Uraian studi kasus";
          }
        } else {
          // PG / Kompleks / Media
          const keys = d.kunci_raw
            .split(/[,;]/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
          const updatedOptions = d.options.map((opt) => ({
            ...opt,
            is_correct: keys.includes(opt.key),
          }));
          d.options = updatedOptions;
        }

        return {
          type: d.type,
          category: d.category || "Umum",
          difficulty: d.difficulty || "sedang",
          question_text: d.question_text,
          case_context: d.case_context,
          media_type:
            d.type === "image_based"
              ? "image"
              : d.type === "media_based"
              ? "video"
              : null,
          media_url: d.media_url,
          options: d.options,
          answer_data: answerData,
          explanation: d.explanation,
          default_points: d.default_points || 10,
          status: "draft",
        };
      });

      const res = await fetch("/api/admin/questions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setDocErr(data.error || "Gagal menyimpan draft hasil dokumen.");
      } else {
        setDocMsg(
          `${data.insertedCount} soal berhasil dimasukkan sebagai DRAFT. Silakan periksa di tabel Bank Soal.`
        );
        setDocDrafts([]);
        setDocFileName("");
        await onImported();
      }
    } catch {
      setDocErr("Terjadi kesalahan jaringan saat menyimpan draft.");
    } finally {
      setDocSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Tab Pilihan */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("excel")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "excel"
              ? "bg-pmr-red text-white border-pmr-red"
              : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
          }`}
        >
          Import Excel (Massal)
        </button>
        <button
          type="button"
          onClick={() => setTab("doc")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "doc"
              ? "bg-pmr-red text-white border-pmr-red"
              : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
          }`}
        >
          Import Word / PDF (ke Draft)
        </button>
      </div>

      {/* ================= TAB EXCEL ================= */}
      {tab === "excel" && (
        <div className="space-y-4 border border-pmr-border rounded-2xl p-4 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-pmr-charcoal">
                Import Soal dari Excel
              </h4>
              <p className="text-xs text-gray-500">
                Unduh template, isi sesuai kolom, unggah, periksa pratinjau, lalu konfirmasi.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="px-4 py-2 rounded-xl border border-pmr-border bg-white hover:bg-pmr-softred text-pmr-darkred text-xs font-semibold"
            >
              Unduh Template Excel (.xlsx)
            </button>
          </div>

          <div className="bg-pmr-softred/70 border border-pmr-border rounded-xl p-3 text-xs text-gray-700">
            <label className="block font-semibold text-pmr-darkred mb-1">
              Pilih File Excel (.xlsx / .xls)
            </label>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleExcelFileChange}
              className="block w-full text-xs text-pmr-charcoal file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-pmr-red file:text-white hover:file:bg-pmr-darkred cursor-pointer"
            />
            {excelFileName && (
              <p className="mt-2 text-[11px] text-gray-600">
                File terpilih: <span className="font-semibold">{excelFileName}</span>
              </p>
            )}
          </div>

          {excelParsing && (
            <p className="text-xs text-pmr-darkred font-semibold">
              Membaca dan memvalidasi baris Excel...
            </p>
          )}

          {excelErr && (
            <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
              {excelErr}
            </div>
          )}

          {excelMsg && (
            <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
              {excelMsg}
            </div>
          )}

          {/* Daftar Error Per Baris */}
          {rowErrors.length > 0 && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 space-y-2">
              <p className="text-xs font-bold text-red-800">
                Ditemukan {rowErrors.length} baris bermasalah (tidak akan diimpor):
              </p>
              <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs text-red-700">
                {rowErrors.map((err) => (
                  <div key={err.rowNumber} className="bg-white/80 border border-red-200 rounded-lg px-3 py-2">
                    <span className="font-bold">Baris Excel {err.rowNumber}:</span>{" "}
                    {err.messages.join("; ")}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pratinjau Baris Valid */}
          {validRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-pmr-charcoal">
                  Pratinjau {validRows.length} soal valid siap dimasukkan:
                </p>
                <button
                  type="button"
                  disabled={excelSaving}
                  onClick={handleConfirmExcelImport}
                  className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold disabled:opacity-60"
                >
                  {excelSaving
                    ? "Menyimpan ke Bank Soal..."
                    : `Konfirmasi & Simpan ${validRows.length} Soal`}
                </button>
              </div>

              <div className="border border-pmr-border rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-pmr-softred text-pmr-darkred sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Baris</th>
                        <th className="px-3 py-2">Jenis</th>
                        <th className="px-3 py-2">Kategori</th>
                        <th className="px-3 py-2">Kesulitan</th>
                        <th className="px-3 py-2">Teks Soal</th>
                        <th className="px-3 py-2">Poin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validRows.map((row) => (
                        <tr key={row.rowNumber} className="border-t border-pmr-border/70">
                          <td className="px-3 py-2 font-mono font-bold text-pmr-darkred">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {QUESTION_TYPE_LABELS[row.type]}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.category}</td>
                          <td className="px-3 py-2 capitalize whitespace-nowrap">{row.difficulty}</td>
                          <td className="px-3 py-2 max-w-md truncate">{row.question_text}</td>
                          <td className="px-3 py-2">{row.default_points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB WORD / PDF ================= */}
      {tab === "doc" && (
        <div className="space-y-4 border border-pmr-border rounded-2xl p-4 bg-white">
          <div>
            <h4 className="text-sm font-bold text-pmr-charcoal">
              Import Soal dari Word (.docx) / PDF Teks
            </h4>
            <p className="text-xs text-gray-500">
              Sistem mengekstrak nomor soal, opsi A–E, Kategori, Kesulitan, dan Kunci bila tertulis. Hasil masuk sebagai DRAFT.
            </p>
          </div>

          <div className="bg-pmr-softred/70 border border-pmr-border rounded-xl p-3 text-xs text-gray-700 space-y-2">
            <label className="block font-semibold text-pmr-darkred">
              Pilih Dokumen (.docx atau .pdf berbasis teks)
            </label>
            <input
              type="file"
              accept=".docx,.pdf"
              onChange={handleDocFileChange}
              className="block w-full text-xs text-pmr-charcoal file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-pmr-red file:text-white hover:file:bg-pmr-darkred cursor-pointer"
            />
            {docFileName && (
              <p className="text-[11px] text-gray-600">
                File terpilih: <span className="font-semibold">{docFileName}</span>
              </p>
            )}
            <p className="text-[11px] text-gray-500">
              Format yang dikenali: <br />
              <code>1. Teks soal...</code> <br />
              <code>A. Opsi A</code> ... <code>D. Opsi D</code> <br />
              <code>Kunci: A</code> | <code>Kategori: Kepemimpinan</code> | <code>Kesulitan: sedang</code>
            </p>
          </div>

          {docExtracting && (
            <p className="text-xs text-pmr-darkred font-semibold">
              Mengekstrak teks dari dokumen...
            </p>
          )}

          {docErr && (
            <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
              {docErr}
            </div>
          )}

          {docMsg && (
            <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
              {docMsg}
            </div>
          )}

          {docNote && (
            <div className="rounded-xl border border-dashed border-pmr-border bg-pmr-softred/50 px-4 py-3 text-xs text-gray-700">
              {docNote}
            </div>
          )}

          {docDrafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-pmr-charcoal">
                    Hasil Ekstraksi ({docDrafts.length} draft) — Wajib Diperiksa Admin:
                  </p>
                  <p className="text-[11px] text-pmr-darkred">
                    Kunci jawaban tidak akan ditebak sistem. Jika kolom Kunci kosong, soal tetap disimpan sebagai DRAFT.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={docSaving}
                  onClick={handleConfirmDocImport}
                  className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold disabled:opacity-60"
                >
                  {docSaving
                    ? "Menyimpan Draft..."
                    : `Konfirmasi & Simpan ${docDrafts.length} Soal ke Draft`}
                </button>
              </div>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {docDrafts.map((draft, idx) => (
                  <div
                    key={idx}
                    className="border border-pmr-border rounded-xl p-4 bg-white space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred font-bold">
                        Draft #{draft.row_number}
                      </span>
                      {draft.needs_review && (
                        <span className="px-2.5 py-1 rounded-full bg-red-50 border border-red-300 text-red-700 font-semibold">
                          Kunci belum terdeteksi — periksa manual
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">Jenis Soal</label>
                        <select
                          value={draft.type}
                          onChange={(e) =>
                            updateDocDraft(idx, { type: e.target.value as QuestionType })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-pmr-border bg-white text-xs"
                        >
                          {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Kategori</label>
                        <input
                          type="text"
                          value={draft.category}
                          onChange={(e) =>
                            updateDocDraft(idx, { category: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-pmr-border text-xs"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Kesulitan</label>
                        <select
                          value={draft.difficulty}
                          onChange={(e) =>
                            updateDocDraft(idx, {
                              difficulty: e.target.value as QuestionDifficulty,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-pmr-border bg-white text-xs"
                        >
                          <option value="mudah">Mudah</option>
                          <option value="sedang">Sedang</option>
                          <option value="sulit">Sulit</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold mb-1">Teks Soal</label>
                      <textarea
                        rows={2}
                        value={draft.question_text}
                        onChange={(e) =>
                          updateDocDraft(idx, { question_text: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-pmr-border text-xs"
                      />
                    </div>

                    {draft.options.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-semibold">Opsi Jawaban Terdeteksi:</p>
                        {draft.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-pmr-softred border border-pmr-border flex items-center justify-center font-bold text-pmr-darkred">
                              {opt.key}
                            </span>
                            <input
                              type="text"
                              value={opt.text}
                              onChange={(e) => {
                                const nextOpts = [...draft.options];
                                nextOpts[oIdx] = { ...opt, text: e.target.value };
                                updateDocDraft(idx, { options: nextOpts });
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-pmr-border text-xs"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">
                          Kunci Jawaban (kosongkan jika belum ada)
                        </label>
                        <input
                          type="text"
                          value={draft.kunci_raw}
                          onChange={(e) =>
                            updateDocDraft(idx, {
                              kunci_raw: e.target.value,
                              needs_review: !e.target.value.trim(),
                            })
                          }
                          placeholder="Contoh: A atau A,C atau BENAR"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-pmr-border text-xs"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Rubrik (Esai/Kasus)</label>
                        <input
                          type="text"
                          value={draft.rubric}
                          onChange={(e) =>
                            updateDocDraft(idx, { rubric: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-pmr-border text-xs"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Poin</label>
                        <input
                          type="number"
                          min={1}
                          value={draft.default_points}
                          onChange={(e) =>
                            updateDocDraft(idx, {
                              default_points: Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-pmr-border text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
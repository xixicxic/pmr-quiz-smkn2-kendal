"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminRole } from "@/types/admin";
import {
  QUESTION_TYPE_LABELS,
  type QuestionRow,
  type QuestionType,
} from "@/types/question";
import type {
  ExamRow,
  ExamStatus,
  ExamWithCounts,
  NavigationMode,
  ResultPublicationMode,
} from "@/types/exam";

interface ExamManagementModuleProps {
  currentRole: AdminRole;
}

interface ExamFormState {
  id?: string;
  title: string;
  description: string;
  duration_minutes: number;
  target_question_count: number;
  default_points: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  navigation_mode: NavigationMode;
  filter_category: string;
  filter_difficulty: "" | "mudah" | "sedang" | "sulit";
  filter_types: QuestionType[];
  schedule_start_at: string;
  schedule_end_at: string;
  result_publication: ResultPublicationMode;
  status: ExamStatus;
}

const DEFAULT_EXAM_FORM: ExamFormState = {
  title: "",
  description: "",
  duration_minutes: 30,
  target_question_count: 10,
  default_points: 10,
  shuffle_questions: true,
  shuffle_options: false,
  navigation_mode: "free",
  filter_category: "",
  filter_difficulty: "",
  filter_types: [],
  schedule_start_at: "",
  schedule_end_at: "",
  result_publication: "manual",
  status: "draft",
};

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const STATUS_BADGE: Record<ExamStatus, string> = {
  draft: "bg-gray-100 text-gray-700 border-gray-300",
  scheduled: "bg-amber-50 text-amber-800 border-amber-300",
  active: "bg-green-50 text-green-800 border-green-300",
  archived: "bg-pmr-softred text-pmr-darkred border-pmr-border",
};

const NAV_LABELS: Record<NavigationMode, string> = {
  free: "Bebas (Boleh Loncat Soal)",
  sequential: "Berurutan (Terkunci Maju)",
};

const PUB_LABELS: Record<ResultPublicationMode, string> = {
  immediate: "Otomatis Langsung Setelah Selesai",
  after_exam: "Setelah Ujian Ditutup Admin",
  manual: "Publikasi Manual oleh Admin",
};

export default function ExamManagementModule({ currentRole }: ExamManagementModuleProps) {
  const canManage = ["super_admin", "admin_ujian"].includes(currentRole);

  const [viewMode, setViewMode] = useState<"list" | "builder">("list");
  const [exams, setExams] = useState<ExamWithCounts[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [listError, setListError] = useState("");
  const [listMsg, setListMsg] = useState("");

  // Data referensi untuk builder
  const [questionBank, setQuestionBank] = useState<QuestionRow[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loadingRef, setLoadingRef] = useState(false);

  // Form Builder
  const [form, setForm] = useState<ExamFormState>(DEFAULT_EXAM_FORM);
  const [selectedMap, setSelectedMap] = useState<
    Record<string, { selected: boolean; custom_points: string }>
  >({});
  const [builderSearch, setBuilderSearch] = useState("");
  const [builderCat, setBuilderCat] = useState("");
  const [builderDiff, setBuilderDiff] = useState("");
  const [builderType, setBuilderType] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [formInfo, setFormInfo] = useState("");

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    setListError("");
    try {
      const res = await fetch("/api/admin/exams", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setListError(data.error || "Gagal memuat paket ujian.");
      } else {
        setExams(data.exams || []);
      }
    } catch {
      setListError("Terjadi kesalahan jaringan saat memuat paket ujian.");
    } finally {
      setLoadingExams(false);
    }
  }, []);

  const loadReferenceData = useCallback(async () => {
    setLoadingRef(true);
    try {
      const [resQ, resC] = await Promise.all([
        fetch("/api/admin/questions", { cache: "no-store" }),
        fetch("/api/admin/categories", { cache: "no-store" }),
      ]);
      const dataQ = await resQ.json();
      const dataC = await resC.json();

      if (resQ.ok && dataQ.ok) {
        setQuestionBank(dataQ.questions || []);
      }
      if (resC.ok && dataC.ok) {
        const names = (dataC.categories || []).map(
          (c: { name: string }) => c.name
        );
        setCategories(names);
      }
    } catch {
      // diabaikan
    } finally {
      setLoadingRef(false);
    }
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const openCreateBuilder = async () => {
    setFormError("");
    setFormInfo("");
    setForm(DEFAULT_EXAM_FORM);
    setSelectedMap({});
    setBuilderSearch("");
    setBuilderCat("");
    setBuilderDiff("");
    setBuilderType("");
    setViewMode("builder");
    await loadReferenceData();
  };

  const openEditBuilder = async (examId: string) => {
    setFormError("");
    setFormInfo("");
    setViewMode("builder");
    await loadReferenceData();

    try {
      const res = await fetch(`/api/admin/exams/${examId}`, { cache: "no-store" });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setFormError(data.error || "Gagal memuat detail paket ujian.");
        return;
      }

      const e: ExamRow = data.exam;
      setForm({
        id: e.id,
        title: e.title,
        description: e.description || "",
        duration_minutes: e.duration_minutes,
        target_question_count: e.target_question_count,
        default_points: e.default_points,
        shuffle_questions: e.shuffle_questions,
        shuffle_options: e.shuffle_options,
        navigation_mode: e.navigation_mode,
        filter_category: e.filter_category || "",
        filter_difficulty: e.filter_difficulty || "",
        filter_types: Array.isArray(e.filter_types) ? e.filter_types : [],
        schedule_start_at: toDatetimeLocal(e.schedule_start_at),
        schedule_end_at: toDatetimeLocal(e.schedule_end_at),
        result_publication: e.result_publication,
        status: e.status,
      });

      const nextMap: Record<string, { selected: boolean; custom_points: string }> = {};
      for (const eq of data.exam_questions || []) {
        nextMap[eq.question_id] = {
          selected: true,
          custom_points:
            eq.custom_points !== null && eq.custom_points !== undefined
              ? String(eq.custom_points)
              : "",
        };
      }
      setSelectedMap(nextMap);
    } catch {
      setFormError("Kesalahan jaringan saat memuat detail paket ujian.");
    }
  };

  const toggleQuestion = (qId: string) => {
    setSelectedMap((prev) => {
      const current = prev[qId] || { selected: false, custom_points: "" };
      return {
        ...prev,
        [qId]: { ...current, selected: !current.selected },
      };
    });
  };

  const updateCustomPoints = (qId: string, value: string) => {
    setSelectedMap((prev) => {
      const current = prev[qId] || { selected: true, custom_points: "" };
      return {
        ...prev,
        [qId]: { ...current, selected: true, custom_points: value },
      };
    });
  };

  // Filter Bank Soal di sisi builder
  const filteredBank = useMemo(() => {
    return questionBank.filter((q) => {
      if (q.status === "archived") return false;
      if (builderSearch.trim()) {
        const s = builderSearch.toLowerCase();
        if (
          !q.question_text.toLowerCase().includes(s) &&
          !q.code.toLowerCase().includes(s) &&
          !q.category.toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      if (builderCat && q.category !== builderCat) return false;
      if (builderDiff && q.difficulty !== builderDiff) return false;
      if (builderType && q.type !== builderType) return false;
      return true;
    });
  }, [questionBank, builderSearch, builderCat, builderDiff, builderType]);

  // Hitung soal terpilih & total estimasi nilai
  const selectedQuestionList = useMemo(() => {
    return questionBank.filter((q) => selectedMap[q.id]?.selected);
  }, [questionBank, selectedMap]);

  const totalEstimatedPoints = useMemo(() => {
    let sum = 0;
    for (const q of selectedQuestionList) {
      const rawCustom = selectedMap[q.id]?.custom_points?.trim();
      const pts = rawCustom ? Number(rawCustom) : form.default_points;
      sum += Math.max(1, Number.isFinite(pts) ? pts : form.default_points);
    }
    return sum;
  }, [selectedQuestionList, selectedMap, form.default_points]);

  // Tombol pilih otomatis berdasarkan filter form (kategori, kesulitan, jenis)
  const handleAutoSelectByFormFilter = () => {
    const allowedTypes = form.filter_types;
    const matched = questionBank.filter((q) => {
      if (q.status !== "active") return false;
      if (form.filter_category && q.category !== form.filter_category) return false;
      if (form.filter_difficulty && q.difficulty !== form.filter_difficulty) return false;
      if (allowedTypes.length > 0 && !allowedTypes.includes(q.type)) return false;
      return true;
    });

    const chosen = matched.slice(0, form.target_question_count);
    const next: Record<string, { selected: boolean; custom_points: string }> = {
      ...selectedMap,
    };
    for (const q of chosen) {
      next[q.id] = {
        selected: true,
        custom_points: next[q.id]?.custom_points || "",
      };
    }
    setSelectedMap(next);
    setFormInfo(
      `Sistem memilih otomatis ${chosen.length} soal sesuai filter (target ${form.target_question_count} soal). Anda masih bisa menyesuaikan centang secara manual.`
    );
  };

  const handleClearSelection = () => {
    setSelectedMap({});
    setFormInfo("Semua pilihan soal dikosongkan.");
  };

  const handleToggleFilterType = (t: QuestionType) => {
    setForm((prev) => {
      const exists = prev.filter_types.includes(t);
      return {
        ...prev,
        filter_types: exists
          ? prev.filter_types.filter((x) => x !== t)
          : [...prev.filter_types, t],
      };
    });
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormInfo("");

    if (!canManage) {
      setFormError("Peran Anda tidak memiliki izin menyimpan paket ujian.");
      return;
    }

    if (!form.title.trim()) {
      setFormError("Judul paket ujian wajib diisi.");
      return;
    }

    if (selectedQuestionList.length === 0) {
      setFormError("Pilih minimal 1 soal dari Bank Soal untuk paket ujian ini.");
      return;
    }

    const questionsPayload = selectedQuestionList.map((q, idx) => {
      const rawCustom = selectedMap[q.id]?.custom_points?.trim();
      return {
        question_id: q.id,
        custom_points: rawCustom ? Math.max(1, Number(rawCustom)) : null,
        sort_order: idx + 1,
      };
    });

    setSaving(true);
    try {
      const payload = {
        title: form.title,
        description: form.description,
        duration_minutes: form.duration_minutes,
        target_question_count: form.target_question_count,
        default_points: form.default_points,
        shuffle_questions: form.shuffle_questions,
        shuffle_options: form.shuffle_options,
        navigation_mode: form.navigation_mode,
        filter_category: form.filter_category || null,
        filter_difficulty: form.filter_difficulty || null,
        filter_types: form.filter_types,
        schedule_start_at: form.schedule_start_at
          ? new Date(form.schedule_start_at).toISOString()
          : null,
        schedule_end_at: form.schedule_end_at
          ? new Date(form.schedule_end_at).toISOString()
          : null,
        result_publication: form.result_publication,
        status: form.status,
        questions: questionsPayload,
      };

      const url = form.id ? `/api/admin/exams/${form.id}` : "/api/admin/exams";
      const method = form.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setFormError(data.error || "Gagal menyimpan paket ujian.");
        setSaving(false);
        return;
      }

      setViewMode("list");
      setListMsg(
        form.id
          ? "Paket ujian berhasil diperbarui."
          : "Paket ujian baru berhasil dibuat."
      );
      await loadExams();
    } catch {
      setFormError("Terjadi kesalahan jaringan saat menyimpan paket ujian.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async (exam: ExamWithCounts) => {
    if (
      !window.confirm(
        `Hapus paket ujian "${exam.title}"? Soal di Bank Soal tidak ikut terhapus, hanya relasi paket ujiannya.`
      )
    ) {
      return;
    }

    setListError("");
    setListMsg("");
    try {
      const res = await fetch(`/api/admin/exams/${exam.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setListError(data.error || "Gagal menghapus paket ujian.");
        return;
      }
      setListMsg(`Paket ujian "${exam.title}" berhasil dihapus.`);
      await loadExams();
    } catch {
      setListError("Terjadi kesalahan jaringan saat menghapus.");
    }
  };

  const handleQuickStatusChange = async (
    exam: ExamWithCounts,
    nextStatus: ExamStatus
  ) => {
    setListError("");
    setListMsg("");
    try {
      const res = await fetch(`/api/admin/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setListError(data.error || "Gagal mengubah status paket ujian.");
        return;
      }
      setListMsg(`Status "${exam.title}" diubah menjadi ${nextStatus}.`);
      await loadExams();
    } catch {
      setListError("Kesalahan jaringan saat mengubah status.");
    }
  };

  // =========================================================================
  // TAMPILAN 1: DAFTAR PAKET UJIAN
  // =========================================================================
  if (viewMode === "list") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-4">
          <div>
            <h2 className="text-lg font-bold text-pmr-charcoal">
              Manajemen Paket Ujian (Exam Builder)
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Atur durasi, jumlah soal, bobot, pengacakan, navigasi, jadwal, dan publikasi nilai.
            </p>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openCreateBuilder}
              className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold shadow-sm"
            >
              + Buat Paket Ujian Baru
            </button>
          )}
        </div>

        {listMsg && (
          <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
            {listMsg}
          </div>
        )}
        {listError && (
          <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
            {listError}
          </div>
        )}

        <div className="border border-pmr-border rounded-2xl overflow-hidden bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
                <tr>
                  <th className="px-3 py-3">Judul Paket</th>
                  <th className="px-3 py-3">Durasi</th>
                  <th className="px-3 py-3">Soal Terpilih / Target</th>
                  <th className="px-3 py-3">Estimasi Nilai</th>
                  <th className="px-3 py-3">Pengacakan</th>
                  <th className="px-3 py-3">Navigasi</th>
                  <th className="px-3 py-3">Publikasi Nilai</th>
                  <th className="px-3 py-3">Jadwal</th>
                  <th className="px-3 py-3">Status</th>
                  {canManage && <th className="px-3 py-3">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {loadingExams ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-gray-500">
                      Memuat paket ujian...
                    </td>
                  </tr>
                ) : exams.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-gray-500">
                      Belum ada paket ujian. Klik &quot;+ Buat Paket Ujian Baru&quot; untuk mulai menyusun ujian.
                    </td>
                  </tr>
                ) : (
                  exams.map((exam) => (
                    <tr
                      key={exam.id}
                      className="border-b border-pmr-border/70 hover:bg-pmr-softred/30"
                    >
                      <td className="px-3 py-2.5 font-semibold text-pmr-charcoal min-w-[180px]">
                        {exam.title}
                        {exam.description && (
                          <p className="text-[11px] font-normal text-gray-500 truncate max-w-xs">
                            {exam.description}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {exam.duration_minutes} menit
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            exam.selected_question_count === exam.target_question_count
                              ? "text-green-700"
                              : "text-pmr-darkred"
                          }`}
                        >
                          {exam.selected_question_count}
                        </span>{" "}
                        / {exam.target_question_count} soal
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-semibold">
                        {exam.total_points_estimate} poin
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5 text-[11px]">
                          <span>
                            Soal: {exam.shuffle_questions ? "Acak" : "Tetap"}
                          </span>
                          <span>
                            Opsi: {exam.shuffle_options ? "Acak" : "Tetap"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {exam.navigation_mode === "free" ? "Bebas" : "Berurutan"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {PUB_LABELS[exam.result_publication]}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] whitespace-nowrap">
                        {exam.schedule_start_at ? (
                          <div>
                            <p>
                              Mulai:{" "}
                              {new Date(exam.schedule_start_at).toLocaleString("id-ID")}
                            </p>
                            {exam.schedule_end_at && (
                              <p>
                                Selesai:{" "}
                                {new Date(exam.schedule_end_at).toLocaleString("id-ID")}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">Tanpa jadwal khusus</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold text-[11px] border uppercase ${
                            STATUS_BADGE[exam.status]
                          }`}
                        >
                          {exam.status}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openEditBuilder(exam.id)}
                              className="px-2.5 py-1 rounded-lg bg-pmr-red hover:bg-pmr-darkred text-white text-[11px] font-semibold"
                            >
                              Edit / Builder
                            </button>

                            {exam.status !== "active" ? (
                              <button
                                type="button"
                                onClick={() => handleQuickStatusChange(exam, "active")}
                                className="px-2.5 py-1 rounded-lg border border-green-300 text-green-800 hover:bg-green-50 text-[11px] font-semibold"
                              >
                                Aktifkan
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleQuickStatusChange(exam, "archived")}
                                className="px-2.5 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                              >
                                Arsipkan
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteExam(exam)}
                              className="px-2.5 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-[11px] font-semibold"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-pmr-border bg-pmr-softred/50 p-4 text-xs text-gray-600">
          <span className="font-semibold text-pmr-darkred">Catatan FASE 3:</span>{" "}
          Paket ujian yang berstatus <strong>active</strong> dan memiliki jumlah soal sesuai target siap dipakai peserta pada <strong>FASE 4</strong>.
        </div>
      </div>
    );
  }

  // =========================================================================
  // TAMPILAN 2: EXAM BUILDER (FORM + PEMILIHAN SOAL)
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-4">
        <div>
          <h2 className="text-lg font-bold text-pmr-charcoal">
            {form.id ? "Edit Paket Ujian" : "Exam Builder — Paket Ujian Baru"}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Atur konfigurasi ujian, filter otomatis, dan pilih soal dari Bank Soal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setViewMode("list")}
          className="px-4 py-2 rounded-xl border border-pmr-border bg-white hover:bg-pmr-softred text-pmr-darkred text-xs font-semibold"
        >
          ← Kembali ke Daftar Paket Ujian
        </button>
      </div>

      {formInfo && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
          {formInfo}
        </div>
      )}

      <form onSubmit={handleSaveExam} className="space-y-5">
        {/* BAGIAN 1: INFORMASI & KONFIGURASI UJIAN */}
        <div className="rounded-2xl border border-pmr-border bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-pmr-charcoal border-b border-pmr-border pb-2">
            1. Informasi &amp; Aturan Ujian
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Judul Paket Ujian</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Contoh: Kuis PMR Wira Bab Kepemimpinan"
                className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
                required
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Deskripsi (Opsional)</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Keterangan singkat paket ujian"
                className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Durasi Ujian (Menit)</label>
              <input
                type="number"
                min={1}
                value={form.duration_minutes}
                onChange={(e) =>
                  setForm({ ...form, duration_minutes: Math.max(1, Number(e.target.value)) })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Target Jumlah Soal</label>
              <input
                type="number"
                min={1}
                value={form.target_question_count}
                onChange={(e) =>
                  setForm({
                    ...form,
                    target_question_count: Math.max(1, Number(e.target.value)),
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Bobot Poin Bawaan</label>
              <input
                type="number"
                min={1}
                value={form.default_points}
                onChange={(e) =>
                  setForm({ ...form, default_points: Math.max(1, Number(e.target.value)) })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Status Paket Ujian</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ExamStatus })}
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-sm"
              >
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled (Terjadwal)</option>
                <option value="active">Active (Siap Digunakan)</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-pmr-softred/60 border border-pmr-border p-3 flex items-center justify-between">
              <div>
                <p className="font-semibold text-pmr-charcoal">Acak Urutan Soal</p>
                <p className="text-[11px] text-gray-500">Tampilkan urutan berbeda tiap peserta</p>
              </div>
              <input
                type="checkbox"
                checked={form.shuffle_questions}
                onChange={(e) =>
                  setForm({ ...form, shuffle_questions: e.target.checked })
                }
                className="w-4 h-4 accent-[#D90429]"
              />
            </div>

            <div className="rounded-xl bg-pmr-softred/60 border border-pmr-border p-3 flex items-center justify-between">
              <div>
                <p className="font-semibold text-pmr-charcoal">Acak Pilihan Jawaban</p>
                <p className="text-[11px] text-gray-500">Acak urutan opsi A/B/C/D</p>
              </div>
              <input
                type="checkbox"
                checked={form.shuffle_options}
                onChange={(e) =>
                  setForm({ ...form, shuffle_options: e.target.checked })
                }
                className="w-4 h-4 accent-[#D90429]"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Navigasi Soal Peserta</label>
              <select
                value={form.navigation_mode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    navigation_mode: e.target.value as NavigationMode,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-sm"
              >
                <option value="free">Bebas (Boleh Loncat Soal)</option>
                <option value="sequential">Berurutan (Terkunci Maju)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Jadwal Mulai (Opsional)</label>
              <input
                type="datetime-local"
                value={form.schedule_start_at}
                onChange={(e) =>
                  setForm({ ...form, schedule_start_at: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Jadwal Selesai (Opsional)</label>
              <input
                type="datetime-local"
                value={form.schedule_end_at}
                onChange={(e) =>
                  setForm({ ...form, schedule_end_at: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Pengaturan Publikasi Nilai</label>
              <select
                value={form.result_publication}
                onChange={(e) =>
                  setForm({
                    ...form,
                    result_publication: e.target.value as ResultPublicationMode,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
              >
                <option value="immediate">Otomatis Langsung</option>
                <option value="after_exam">Setelah Ujian Ditutup Admin</option>
                <option value="manual">Manual oleh Admin</option>
              </select>
            </div>
          </div>
        </div>

        {/* BAGIAN 2: ATURAN FILTER & AUTO SELECT */}
        <div className="rounded-2xl border border-pmr-border bg-white p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pmr-border pb-2">
            <h3 className="text-sm font-bold text-pmr-charcoal">
              2. Filter Bank Soal &amp; Pilih Otomatis
            </h3>
            <span className="text-[11px] text-gray-500">
              Filter ini dipakai untuk tombol &quot;Pilih Otomatis Sesuai Filter&quot;
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Filter Kategori Ujian</label>
              <select
                value={form.filter_category}
                onChange={(e) =>
                  setForm({ ...form, filter_category: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
              >
                <option value="">Semua Kategori</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Filter Tingkat Kesulitan</label>
              <select
                value={form.filter_difficulty}
                onChange={(e) =>
                  setForm({
                    ...form,
                    filter_difficulty: e.target.value as
                      | ""
                      | "mudah"
                      | "sedang"
                      | "sulit",
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
              >
                <option value="">Semua Kesulitan</option>
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sulit">Sulit</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={handleAutoSelectByFormFilter}
                className="flex-1 px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold"
              >
                Pilih Otomatis ({form.target_question_count} Soal)
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                className="px-3.5 py-2 rounded-xl border border-pmr-border hover:bg-pmr-softred font-semibold"
              >
                Kosongkan
              </button>
            </div>
          </div>

          <div>
            <p className="font-semibold text-pmr-charcoal mb-1.5">
              Jenis Soal yang Diizinkan (Kosongkan = semua jenis, centang bisa lebih dari satu):
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => {
                const active = form.filter_types.includes(val as QuestionType);
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleToggleFilterType(val as QuestionType)}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-pmr-red text-white border-pmr-red"
                        : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* BAGIAN 3: PILIH SOAL DARI BANK SOAL */}
        <div className="rounded-2xl border border-pmr-border bg-white p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pmr-border pb-2">
            <div>
              <h3 className="text-sm font-bold text-pmr-charcoal">
                3. Pilih Soal dari Bank Soal
              </h3>
              <p className="text-[11px] text-gray-500">
                Centang soal yang akan masuk paket ujian. Kamu bisa mengisi bobot khusus per soal bila perlu.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred font-bold">
                Terpilih: {selectedQuestionList.length} / Target {form.target_question_count}
              </span>
              <span className="px-3 py-1 rounded-full bg-white border border-pmr-border text-pmr-charcoal font-bold">
                Total Nilai: {totalEstimatedPoints} poin
              </span>
            </div>
          </div>

          {loadingRef ? (
            <p className="text-pmr-darkred font-semibold">Memuat bank soal...</p>
          ) : questionBank.length === 0 ? (
            <div className="rounded-xl bg-pmr-softred border border-pmr-border p-4 text-pmr-darkred font-medium">
              Bank Soal masih kosong. Tambahkan soal terlebih dahulu di menu Question Bank sebelum menyusun paket ujian.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={builderSearch}
                  onChange={(e) => setBuilderSearch(e.target.value)}
                  placeholder="Cari kode atau teks soal..."
                  className="px-3 py-2 rounded-xl border border-pmr-border text-xs"
                />
                <select
                  value={builderCat}
                  onChange={(e) => setBuilderCat(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                >
                  <option value="">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={builderDiff}
                  onChange={(e) => setBuilderDiff(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                >
                  <option value="">Semua Kesulitan</option>
                  <option value="mudah">Mudah</option>
                  <option value="sedang">Sedang</option>
                  <option value="sulit">Sulit</option>
                </select>
                <select
                  value={builderType}
                  onChange={(e) => setBuilderType(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                >
                  <option value="">Semua Jenis Soal</option>
                  {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="border border-pmr-border rounded-xl overflow-hidden">
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-pmr-softred text-pmr-darkred sticky top-0">
                      <tr>
                        <th className="px-3 py-2 w-12">Pilih</th>
                        <th className="px-3 py-2">Kode</th>
                        <th className="px-3 py-2">Jenis</th>
                        <th className="px-3 py-2">Kategori</th>
                        <th className="px-3 py-2">Kesulitan</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Teks Soal</th>
                        <th className="px-3 py-2 w-28">Bobot Khusus</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBank.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                            Tidak ada soal yang cocok dengan filter pencarian.
                          </td>
                        </tr>
                      ) : (
                        filteredBank.map((q) => {
                          const state = selectedMap[q.id] || {
                            selected: false,
                            custom_points: "",
                          };
                          return (
                            <tr
                              key={q.id}
                              className={`border-t border-pmr-border/70 ${
                                state.selected ? "bg-pmr-softred/50" : ""
                              }`}
                            >
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  checked={state.selected}
                                  onChange={() => toggleQuestion(q.id)}
                                  className="w-4 h-4 accent-[#D90429]"
                                />
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-pmr-darkred whitespace-nowrap">
                                {q.code}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                {QUESTION_TYPE_LABELS[q.type]}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">{q.category}</td>
                              <td className="px-3 py-2 capitalize whitespace-nowrap">
                                {q.difficulty}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">{q.status}</td>
                              <td className="px-3 py-2 max-w-sm truncate">
                                {q.question_text}
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  min={1}
                                  disabled={!state.selected}
                                  value={state.custom_points}
                                  onChange={(e) =>
                                    updateCustomPoints(q.id, e.target.value)
                                  }
                                  placeholder={`Default ${form.default_points}`}
                                  className="w-24 px-2 py-1 rounded-lg border border-pmr-border text-xs disabled:opacity-40"
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {formError && (
          <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
            {formError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className="px-5 py-2.5 rounded-xl border border-pmr-border bg-white text-xs font-semibold hover:bg-pmr-softred"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold shadow-sm disabled:opacity-60"
          >
            {saving
              ? "Menyimpan Paket Ujian..."
              : form.id
              ? "Simpan Perubahan Paket Ujian"
              : "Simpan Paket Ujian Baru"}
          </button>
        </div>
      </form>
    </div>
  );
}
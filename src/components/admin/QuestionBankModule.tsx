"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AdminRole } from "@/types/admin";
import {
  QUESTION_TYPE_LABELS,
  type QuestionAnswerData,
  type QuestionCategoryRow,
  type QuestionDifficulty,
  type QuestionOption,
  type QuestionRow,
  type QuestionStatus,
  type QuestionType,
  type QuestionVersionRow,
} from "@/types/question";
import QuestionImportModule from "@/components/admin/QuestionImportModule";

interface QuestionBankModuleProps {
  currentRole: AdminRole;
}

interface FormState {
  id?: string;
  type: QuestionType;
  category: string;
  difficulty: QuestionDifficulty;
  question_text: string;
  case_context: string;
  media_type: "image" | "video" | "audio";
  media_url: string;
  options: QuestionOption[];
  accepted_answers_text: string;
  true_false_answer: boolean;
  rubric: string;
  max_score: number;
  answer_format: string;
  explanation: string;
  default_points: number;
  status: QuestionStatus;
  change_note: string;
}

const DEFAULT_FORM: FormState = {
  type: "multiple_choice",
  category: "Kepemimpinan",
  difficulty: "sedang",
  question_text: "",
  case_context: "",
  media_type: "video",
  media_url: "",
  options: [
    { key: "A", text: "", is_correct: true },
    { key: "B", text: "", is_correct: false },
    { key: "C", text: "", is_correct: false },
    { key: "D", text: "", is_correct: false },
  ],
  accepted_answers_text: "",
  true_false_answer: true,
  rubric: "",
  max_score: 20,
  answer_format: "Uraian singkat terstruktur",
  explanation: "",
  default_points: 10,
  status: "active",
  change_note: "",
};

export default function QuestionBankModule({ currentRole }: QuestionBankModuleProps) {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [categories, setCategories] = useState<QuestionCategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [showImportPanel, setShowImportPanel] = useState(false);

  // Filter
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterDifficulty, setFilterDifficulty] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Modal Tambah/Edit Soal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Modal Pratinjau
  const [previewQuestion, setPreviewQuestion] = useState<QuestionRow | null>(null);

  // Modal Riwayat Versi
  const [versionModalQuestion, setVersionModalQuestion] = useState<QuestionRow | null>(null);
  const [versions, setVersions] = useState<QuestionVersionRow[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  // Modal Tambah Kategori
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catOpen, setCatOpen] = useState(false);

  const canEdit = ["super_admin", "admin_ujian", "pemeriksa"].includes(currentRole);
  const canDelete = ["super_admin", "admin_ujian"].includes(currentRole);
  const canImport = ["super_admin", "admin_ujian", "pemeriksa"].includes(currentRole);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/categories", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.ok) setCategories(data.categories || []);
    } catch {
      // diabaikan
    }
  }, []);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (filterType) params.set("type", filterType);
      if (filterCategory) params.set("category", filterCategory);
      if (filterDifficulty) params.set("difficulty", filterDifficulty);
      if (filterStatus) params.set("status", filterStatus);

      const res = await fetch(`/api/admin/questions?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal memuat bank soal.");
      } else {
        setQuestions(data.questions || []);
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat memuat soal.");
    } finally {
      setLoading(false);
    }
  }, [search, filterType, filterCategory, filterDifficulty, filterStatus]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadQuestions();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadQuestions]);

  const resetOptionsForType = (type: QuestionType, baseCategory: string) => {
    setForm((prev) => {
      if (
        ["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(type)
      ) {
        return {
          ...prev,
          type,
          category: baseCategory || prev.category,
          options:
            prev.options.length >= 2
              ? prev.options
              : [
                  { key: "A", text: "", is_correct: true },
                  { key: "B", text: "", is_correct: false },
                  { key: "C", text: "", is_correct: false },
                  { key: "D", text: "", is_correct: false },
                ],
          media_type:
            type === "image_based" ? "image" : type === "media_based" ? "video" : prev.media_type,
        };
      }
      return {
        ...prev,
        type,
        category: baseCategory || prev.category,
      };
    });
  };

  const openCreateForm = () => {
    const baseCat = categories[0]?.name || "Umum";
    setForm({ ...DEFAULT_FORM, category: baseCat });
    setFormError("");
    setFormOpen(true);
  };

  const openEditForm = (q: QuestionRow) => {
    const ad = q.answer_data || {};
    setForm({
      id: q.id,
      type: q.type,
      category: q.category,
      difficulty: q.difficulty,
      question_text: q.question_text,
      case_context: q.case_context || "",
      media_type: q.media_type || (q.type === "image_based" ? "image" : "video"),
      media_url: q.media_url || "",
      options:
        Array.isArray(q.options) && q.options.length > 0
          ? q.options
          : [
              { key: "A", text: "", is_correct: true },
              { key: "B", text: "", is_correct: false },
            ],
      accepted_answers_text: Array.isArray(ad.accepted_answers)
        ? ad.accepted_answers.join(", ")
        : "",
      true_false_answer: ad.true_false_answer !== false,
      rubric: ad.rubric || "",
      max_score: ad.max_score || q.default_points || 20,
      answer_format: ad.answer_format || "Uraian singkat terstruktur",
      explanation: q.explanation || "",
      default_points: q.default_points || 10,
      status: q.status,
      change_note: "",
    });
    setFormError("");
    setFormOpen(true);
  };

  const handleOptionTextChange = (idx: number, value: string) => {
    setForm((prev) => {
      const copy = [...prev.options];
      copy[idx] = { ...copy[idx], text: value };
      return { ...prev, options: copy };
    });
  };

  const handleOptionCorrectChange = (idx: number, checked: boolean) => {
    setForm((prev) => {
      const isSingle = prev.type !== "multiple_choice_complex";
      const copy = prev.options.map((opt, i) => {
        if (isSingle) {
          return { ...opt, is_correct: i === idx ? checked : false };
        }
        return i === idx ? { ...opt, is_correct: checked } : opt;
      });
      return { ...prev, options: copy };
    });
  };

  const addOptionRow = () => {
    setForm((prev) => {
      if (prev.options.length >= 6) return prev;
      const nextKey = String.fromCharCode(65 + prev.options.length);
      return {
        ...prev,
        options: [...prev.options, { key: nextKey, text: "", is_correct: false }],
      };
    });
  };

  const removeOptionRow = (idx: number) => {
    setForm((prev) => {
      if (prev.options.length <= 2) return prev;
      const filtered = prev.options
        .filter((_, i) => i !== idx)
        .map((opt, i) => ({ ...opt, key: String.fromCharCode(65 + i) }));
      if (!filtered.some((o) => o.is_correct)) {
        filtered[0] = { ...filtered[0], is_correct: true };
      }
      return { ...prev, options: filtered };
    });
  };

  const buildAnswerData = (): QuestionAnswerData => {
    if (form.type === "short_answer") {
      return {
        accepted_answers: form.accepted_answers_text
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
    }
    if (form.type === "true_false") {
      return { true_false_answer: form.true_false_answer };
    }
    if (form.type === "essay") {
      return { rubric: form.rubric, max_score: form.max_score };
    }
    if (form.type === "case_study") {
      return {
        answer_format: form.answer_format,
        rubric: form.rubric,
        max_score: form.max_score,
      };
    }
    return {};
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!form.question_text.trim()) {
      setFormError("Teks pertanyaan wajib diisi.");
      return;
    }

    if (["image_based", "media_based"].includes(form.type) && !form.media_url.trim()) {
      setFormError("URL media (gambar/video/audio) wajib diisi.");
      return;
    }

    if (
      ["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(
        form.type
      )
    ) {
      const validOpts = form.options.filter((o) => o.text.trim() !== "");
      if (validOpts.length < 2) {
        setFormError("Minimal 2 opsi jawaban harus diisi teksnya.");
        return;
      }
      if (!validOpts.some((o) => o.is_correct)) {
        setFormError("Tandai minimal 1 opsi sebagai jawaban benar.");
        return;
      }
    }

    if (form.type === "short_answer" && !form.accepted_answers_text.trim()) {
      setFormError("Isi minimal 1 kunci jawaban yang diterima (pisahkan dengan koma).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type: form.type,
        category: form.category,
        difficulty: form.difficulty,
        question_text: form.question_text,
        case_context: form.case_context,
        media_type:
          form.type === "image_based"
            ? "image"
            : form.type === "media_based"
            ? form.media_type
            : null,
        media_url: form.media_url,
        options: form.options.filter((o) => o.text.trim() !== ""),
        answer_data: buildAnswerData(),
        explanation: form.explanation,
        default_points: form.default_points,
        status: form.status,
        change_note: form.change_note || "Pembaruan dari formulir admin",
      };

      const url = form.id ? `/api/admin/questions/${form.id}` : "/api/admin/questions";
      const method = form.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.error || "Gagal menyimpan soal.");
        setSaving(false);
        return;
      }

      setFormOpen(false);
      setInfoMsg(form.id ? "Soal berhasil diperbarui (versi baru tercatat)." : "Soal baru berhasil ditambahkan.");
      await loadQuestions();
    } catch {
      setFormError("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch(`/api/admin/questions/${id}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal menduplikat soal.");
        return;
      }
      setInfoMsg(`Soal berhasil diduplikat sebagai draft (${data.question.code}).`);
      await loadQuestions();
    } catch {
      setErrorMsg("Kesalahan jaringan saat menduplikat.");
    }
  };

  const handleArchiveToggle = async (id: string) => {
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch(`/api/admin/questions/${id}/archive`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal mengubah status arsip.");
        return;
      }
      setInfoMsg(
        data.question.status === "archived"
          ? "Soal dipindahkan ke arsip."
          : "Soal dipulihkan menjadi aktif."
      );
      await loadQuestions();
    } catch {
      setErrorMsg("Kesalahan jaringan saat mengubah status.");
    }
  };

  const handleDelete = async (q: QuestionRow) => {
    if (!window.confirm(`Hapus permanen soal ${q.code}? Tindakan ini tidak dapat dibatalkan.`)) {
      return;
    }
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch(`/api/admin/questions/${q.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal menghapus soal.");
        return;
      }
      setInfoMsg(`Soal ${q.code} berhasil dihapus.`);
      await loadQuestions();
    } catch {
      setErrorMsg("Kesalahan jaringan saat menghapus soal.");
    }
  };

  const openVersionHistory = async (q: QuestionRow) => {
    setVersionModalQuestion(q);
    setVersions([]);
    setVersionsLoading(true);
    try {
      const res = await fetch(`/api/admin/questions/${q.id}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.ok) {
        setVersions(data.versions || []);
      }
    } catch {
      // diabaikan
    } finally {
      setVersionsLoading(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!catName.trim()) return;

    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catName, description: catDesc }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Gagal menambah kategori.");
        return;
      }
      setCatName("");
      setCatDesc("");
      setCatOpen(false);
      await loadCategories();
      setInfoMsg("Kategori baru berhasil ditambahkan.");
    } catch {
      setErrorMsg("Kesalahan jaringan saat menambah kategori.");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tombol Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pmr-border pb-4">
        <div>
          <h2 className="text-lg font-bold text-pmr-charcoal">Bank Soal PMR</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Input manual 8 jenis soal, impor Excel &amp; Word/PDF, pencarian, filter, pratinjau, duplikat, arsip, dan riwayat versi.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setCatOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-pmr-border bg-white hover:bg-pmr-softred text-pmr-darkred text-xs font-semibold"
          >
            + Kategori
          </button>

          {canImport && (
            <button
              type="button"
              onClick={() => setShowImportPanel((v) => !v)}
              className="px-4 py-2 rounded-xl border border-pmr-red bg-white hover:bg-pmr-softred text-pmr-darkred text-xs font-semibold"
            >
              {showImportPanel ? "Tutup Panel Import" : "Import Excel / Word / PDF"}
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={openCreateForm}
              className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold shadow-sm"
            >
              + Tambah Soal Manual
            </button>
          )}
        </div>
      </div>

      {/* Panel Import Excel & Dokumen */}
      {showImportPanel && canImport && (
        <div className="rounded-2xl border border-pmr-border bg-white p-4 shadow-sm">
          <QuestionImportModule
            currentRole={currentRole}
            onImported={async () => {
              await loadQuestions();
            }}
          />
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-xs text-green-800 font-medium">
          {infoMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
          {errorMsg}
        </div>
      )}

      {/* Baris Pencarian & Filter */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-pmr-softred/60 border border-pmr-border rounded-2xl p-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari kode, teks soal, kategori..."
          className="md:col-span-2 px-3.5 py-2 rounded-xl border border-pmr-border bg-white text-xs focus:outline-none focus:ring-2 focus:ring-pmr-red"
        />

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
        >
          <option value="">Semua Jenis Soal</option>
          {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
        >
          <option value="">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={filterDifficulty}
            onChange={(e) => setFilterDifficulty(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-pmr-border bg-white text-xs"
          >
            <option value="">Kesulitan</option>
            <option value="mudah">Mudah</option>
            <option value="sedang">Sedang</option>
            <option value="sulit">Sulit</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-pmr-border bg-white text-xs"
          >
            <option value="">Status</option>
            <option value="active">Aktif</option>
            <option value="draft">Draft</option>
            <option value="archived">Arsip</option>
          </select>
        </div>
      </div>

      {/* Tabel Soal */}
      <div className="border border-pmr-border rounded-2xl overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-pmr-softred text-pmr-darkred border-b border-pmr-border">
              <tr>
                <th className="px-3 py-3">Kode</th>
                <th className="px-3 py-3">Jenis</th>
                <th className="px-3 py-3">Kategori</th>
                <th className="px-3 py-3">Kesulitan</th>
                <th className="px-3 py-3">Poin</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Versi</th>
                <th className="px-3 py-3">Pratinjau Singkat</th>
                <th className="px-3 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    Memuat bank soal...
                  </td>
                </tr>
              ) : questions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    Belum ada soal yang cocok. Klik &quot;+ Tambah Soal Manual&quot; atau &quot;Import Excel / Word / PDF&quot;.
                  </td>
                </tr>
              ) : (
                questions.map((q) => (
                  <tr key={q.id} className="border-b border-pmr-border/70 hover:bg-pmr-softred/30">
                    <td className="px-3 py-2.5 font-mono font-semibold text-pmr-darkred whitespace-nowrap">
                      {q.code}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {QUESTION_TYPE_LABELS[q.type] || q.type}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{q.category}</td>
                    <td className="px-3 py-2.5 capitalize whitespace-nowrap">{q.difficulty}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{q.default_points}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold text-[11px] border ${
                          q.status === "active"
                            ? "bg-green-50 text-green-800 border-green-200"
                            : q.status === "archived"
                            ? "bg-gray-100 text-gray-600 border-gray-300"
                            : "bg-pmr-softred text-pmr-darkred border-pmr-border"
                        }`}
                      >
                        {q.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">v{q.version}</td>
                    <td className="px-3 py-2.5 max-w-xs truncate">{q.question_text}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setPreviewQuestion(q)}
                          className="px-2 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                        >
                          Pratinjau
                        </button>
                        <button
                          type="button"
                          onClick={() => openVersionHistory(q)}
                          className="px-2 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                        >
                          Versi
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditForm(q)}
                              className="px-2 py-1 rounded-lg bg-pmr-red hover:bg-pmr-darkred text-white text-[11px] font-semibold"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(q.id)}
                              className="px-2 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                            >
                              Duplikat
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchiveToggle(q.id)}
                              className="px-2 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                            >
                              {q.status === "archived" ? "Pulihkan" : "Arsip"}
                            </button>
                          </>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(q)}
                            className="px-2 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-[11px] font-semibold"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL TAMBAH KATEGORI */}
      {catOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-pmr-border max-w-md w-full p-6 shadow-lg">
            <h3 className="text-base font-bold text-pmr-charcoal">Tambah Kategori Soal</h3>
            <form onSubmit={handleAddCategory} className="space-y-3 mt-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Kategori</label>
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Contoh: Evakuasi dan Transportasi"
                  className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Deskripsi (Opsional)</label>
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Keterangan singkat"
                  className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatOpen(false)}
                  className="px-4 py-2 rounded-xl border border-pmr-border text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold"
                >
                  Simpan Kategori
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL FORM SOAL MANUAL */}
      {formOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center px-4 py-6 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-pmr-border max-w-3xl w-full p-6 shadow-xl my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-pmr-border pb-3 mb-4">
              <h3 className="text-base font-bold text-pmr-charcoal">
                {form.id ? "Edit Soal Bank Soal" : "Tambah Soal Manual"}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1 rounded-lg border border-pmr-border text-xs font-semibold"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jenis Soal (8 Pilihan)</label>
                  <select
                    value={form.type}
                    onChange={(e) => resetOptionsForType(e.target.value as QuestionType, form.category)}
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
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
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                  >
                    {categories.length === 0 && <option value="Umum">Umum</option>}
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Tingkat Kesulitan</label>
                  <select
                    value={form.difficulty}
                    onChange={(e) =>
                      setForm({ ...form, difficulty: e.target.value as QuestionDifficulty })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                  >
                    <option value="mudah">Mudah</option>
                    <option value="sedang">Sedang</option>
                    <option value="sulit">Sulit</option>
                  </select>
                </div>
              </div>

              {form.type === "case_study" && (
                <div>
                  <label className="block font-semibold mb-1">Narasi / Skenario Kasus</label>
                  <textarea
                    rows={3}
                    value={form.case_context}
                    onChange={(e) => setForm({ ...form, case_context: e.target.value })}
                    placeholder="Tuliskan kronologi atau situasi kasus PMR di sini..."
                    className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
                  />
                </div>
              )}

              {form.type === "image_based" && (
                <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3.5 space-y-2">
                  <label className="block font-semibold text-pmr-darkred">
                    URL / Path Gambar (Soal Bergambar)
                  </label>
                  <input
                    type="text"
                    value={form.media_url}
                    onChange={(e) => setForm({ ...form, media_url: e.target.value })}
                    placeholder="Contoh: /images/contoh.jpg atau https://..."
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                  />
                </div>
              )}

              {form.type === "media_based" && (
                <div className="rounded-xl bg-pmr-softred border border-pmr-border p-3.5 space-y-2.5">
                  <label className="block font-semibold text-pmr-darkred">
                    Media Video / Audio
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <select
                      value={form.media_type}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          media_type: e.target.value as "video" | "audio",
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                    >
                      <option value="video">Video</option>
                      <option value="audio">Audio</option>
                    </select>
                    <input
                      type="text"
                      value={form.media_url}
                      onChange={(e) => setForm({ ...form, media_url: e.target.value })}
                      placeholder="Contoh: /videos/intro.mp4"
                      className="md:col-span-2 px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">
                  {form.type === "true_false" ? "Pernyataan Benar / Salah" : "Teks Pertanyaan"}
                </label>
                <textarea
                  rows={2}
                  value={form.question_text}
                  onChange={(e) => setForm({ ...form, question_text: e.target.value })}
                  placeholder="Tulis teks soal atau pernyataan..."
                  className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-sm"
                  required
                />
              </div>

              {["multiple_choice", "multiple_choice_complex", "image_based", "media_based"].includes(
                form.type
              ) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold">
                      Opsi Jawaban (
                      {form.type === "multiple_choice_complex"
                        ? "Bisa centang lebih dari 1 benar"
                        : "Pilih 1 kunci benar"}
                      )
                    </label>
                    <button
                      type="button"
                      onClick={addOptionRow}
                      className="px-2.5 py-1 rounded-lg border border-pmr-border hover:bg-pmr-softred text-[11px] font-semibold"
                    >
                      + Tambah Opsi
                    </button>
                  </div>

                  {form.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-pmr-softred border border-pmr-border flex items-center justify-center font-bold text-pmr-darkred shrink-0">
                        {opt.key}
                      </span>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => handleOptionTextChange(idx, e.target.value)}
                        placeholder={`Teks pilihan ${opt.key}`}
                        className="flex-1 px-3 py-2 rounded-xl border border-pmr-border text-xs"
                      />
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                        <input
                          type={form.type === "multiple_choice_complex" ? "checkbox" : "radio"}
                          name="correct-option"
                          checked={opt.is_correct}
                          onChange={(e) => handleOptionCorrectChange(idx, e.target.checked)}
                        />
                        Benar
                      </label>
                      <button
                        type="button"
                        onClick={() => removeOptionRow(idx)}
                        className="px-2 py-1 rounded-lg border border-pmr-border text-[11px] hover:bg-red-50 text-red-700"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {form.type === "true_false" && (
                <div>
                  <label className="block font-semibold mb-1.5">Kunci Jawaban Benar/Salah</label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, true_false_answer: true })}
                      className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                        form.true_false_answer
                          ? "bg-pmr-red text-white border-pmr-red"
                          : "bg-white border-pmr-border"
                      }`}
                    >
                      BENAR
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, true_false_answer: false })}
                      className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                        !form.true_false_answer
                          ? "bg-pmr-red text-white border-pmr-red"
                          : "bg-white border-pmr-border"
                      }`}
                    >
                      SALAH
                    </button>
                  </div>
                </div>
              )}

              {form.type === "short_answer" && (
                <div>
                  <label className="block font-semibold mb-1">
                    Kunci Jawaban Diterima (pisahkan dengan koma)
                  </label>
                  <input
                    type="text"
                    value={form.accepted_answers_text}
                    onChange={(e) => setForm({ ...form, accepted_answers_text: e.target.value })}
                    placeholder="Contoh: WIRA, Wira, Palang Merah Remaja Wira"
                    className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-xs"
                  />
                </div>
              )}

              {(form.type === "essay" || form.type === "case_study") && (
                <div className="space-y-3">
                  {form.type === "case_study" && (
                    <div>
                      <label className="block font-semibold mb-1">Format Jawaban Studi Kasus</label>
                      <input
                        type="text"
                        value={form.answer_format}
                        onChange={(e) => setForm({ ...form, answer_format: e.target.value })}
                        placeholder="Contoh: Analisis risiko + langkah pertolongan"
                        className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-xs"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block font-semibold mb-1">Rubrik Penilaian Pemeriksa</label>
                      <textarea
                        rows={2}
                        value={form.rubric}
                        onChange={(e) => setForm({ ...form, rubric: e.target.value })}
                        placeholder="Poin kunci jawaban yang harus dinilai pemeriksa..."
                        className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Skor Maksimal</label>
                      <input
                        type="number"
                        min={1}
                        value={form.max_score}
                        onChange={(e) => setForm({ ...form, max_score: Number(e.target.value) })}
                        className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Bobot / Poin Bawaan</label>
                  <input
                    type="number"
                    min={1}
                    value={form.default_points}
                    onChange={(e) => setForm({ ...form, default_points: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status Soal</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as QuestionStatus })}
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border bg-white text-xs"
                  >
                    <option value="active">Aktif</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Arsip</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Catatan Perubahan Versi</label>
                  <input
                    type="text"
                    value={form.change_note}
                    onChange={(e) => setForm({ ...form, change_note: e.target.value })}
                    placeholder="Contoh: Perbaikan redaksi pilihan B"
                    className="w-full px-3 py-2 rounded-xl border border-pmr-border text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Pembahasan / Penjelasan (Opsional)</label>
                <textarea
                  rows={2}
                  value={form.explanation}
                  onChange={(e) => setForm({ ...form, explanation: e.target.value })}
                  placeholder="Penjelasan kunci jawaban..."
                  className="w-full px-3.5 py-2 rounded-xl border border-pmr-border text-xs"
                />
              </div>

              {formError && (
                <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-2.5 text-xs text-pmr-darkred font-medium">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-pmr-border">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-pmr-border text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : form.id ? "Simpan Perubahan Soal" : "Simpan Soal Baru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU SOAL */}
      {previewQuestion && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-pmr-border max-w-xl w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-pmr-border pb-3 mb-4">
              <div>
                <p className="text-xs font-mono text-pmr-darkred font-bold">
                  {previewQuestion.code} • {QUESTION_TYPE_LABELS[previewQuestion.type]}
                </p>
                <h3 className="text-base font-bold text-pmr-charcoal">
                  Pratinjau Soal
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                className="px-3 py-1 rounded-lg border border-pmr-border text-xs font-semibold"
              >
                Tutup
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred font-semibold">
                  Kategori: {previewQuestion.category}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred font-semibold">
                  Kesulitan: {previewQuestion.difficulty}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-pmr-softred border border-pmr-border text-pmr-darkred font-semibold">
                  Poin: {previewQuestion.default_points}
                </span>
              </div>

              {previewQuestion.case_context && (
                <div className="p-3 rounded-xl bg-pmr-softred border border-pmr-border text-xs">
                  <p className="font-bold text-pmr-darkred mb-1">Konteks Kasus:</p>
                  <p className="whitespace-pre-wrap text-pmr-charcoal">
                    {previewQuestion.case_context}
                  </p>
                </div>
              )}

              {previewQuestion.media_url && (
                <div className="p-3 rounded-xl border border-pmr-border bg-gray-50 text-xs">
                  <p className="font-semibold text-pmr-darkred mb-1">
                    Media ({previewQuestion.media_type}):
                  </p>
                  {previewQuestion.media_type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewQuestion.media_url}
                      alt="Media Soal"
                      className="max-h-56 rounded-lg border border-pmr-border object-contain"
                    />
                  ) : previewQuestion.media_type === "audio" ? (
                    <audio controls src={previewQuestion.media_url} className="w-full" />
                  ) : (
                    <video controls src={previewQuestion.media_url} className="w-full max-h-56 rounded-lg" />
                  )}
                  <p className="text-[11px] text-gray-500 mt-1 break-all">
                    {previewQuestion.media_url}
                  </p>
                </div>
              )}

              <div>
                <p className="font-semibold text-pmr-charcoal">
                  {previewQuestion.question_text}
                </p>
              </div>

              {previewQuestion.options && previewQuestion.options.length > 0 && (
                <div className="space-y-1.5">
                  {previewQuestion.options.map((opt) => (
                    <div
                      key={opt.key}
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
                        opt.is_correct
                          ? "bg-pmr-softred border-pmr-red text-pmr-darkred font-semibold"
                          : "bg-white border-pmr-border"
                      }`}
                    >
                      <span>
                        <strong className="mr-2">{opt.key}.</strong>
                        {opt.text}
                      </span>
                      {opt.is_correct && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-pmr-red text-white">
                          Kunci
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {previewQuestion.type === "true_false" && (
                <p className="text-xs font-semibold text-pmr-darkred">
                  Kunci: {previewQuestion.answer_data?.true_false_answer ? "BENAR" : "SALAH"}
                </p>
              )}

              {previewQuestion.type === "short_answer" && (
                <div className="text-xs">
                  <p className="font-semibold text-pmr-darkred">Kunci Jawaban Diterima:</p>
                  <p className="mt-1">
                    {(previewQuestion.answer_data?.accepted_answers || []).join(", ") || "-"}
                  </p>
                </div>
              )}

              {(previewQuestion.type === "essay" || previewQuestion.type === "case_study") && (
                <div className="p-3 rounded-xl bg-pmr-softred border border-pmr-border text-xs space-y-1">
                  {previewQuestion.answer_data?.answer_format && (
                    <p>
                      <strong>Format Jawaban:</strong>{" "}
                      {previewQuestion.answer_data.answer_format}
                    </p>
                  )}
                  <p>
                    <strong>Rubrik Pemeriksa:</strong>{" "}
                    {previewQuestion.answer_data?.rubric || "-"}
                  </p>
                  <p>
                    <strong>Skor Maksimal:</strong>{" "}
                    {previewQuestion.answer_data?.max_score || previewQuestion.default_points}
                  </p>
                </div>
              )}

              {previewQuestion.explanation && (
                <div className="p-3 rounded-xl border border-dashed border-pmr-border text-xs text-gray-600">
                  <strong className="text-pmr-darkred">Pembahasan:</strong>{" "}
                  {previewQuestion.explanation}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL RIWAYAT VERSI */}
      {versionModalQuestion && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-pmr-border max-w-xl w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-pmr-border pb-3 mb-4">
              <div>
                <p className="text-xs font-mono font-bold text-pmr-darkred">
                  {versionModalQuestion.code}
                </p>
                <h3 className="text-base font-bold text-pmr-charcoal">
                  Riwayat Versi Soal
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVersionModalQuestion(null)}
                className="px-3 py-1 rounded-lg border border-pmr-border text-xs font-semibold"
              >
                Tutup
              </button>
            </div>

            {versionsLoading ? (
              <p className="text-xs text-gray-500">Memuat riwayat versi...</p>
            ) : versions.length === 0 ? (
              <p className="text-xs text-gray-500">Belum ada riwayat versi.</p>
            ) : (
              <div className="space-y-3">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-pmr-border p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-pmr-darkred">
                        Versi {v.version}
                      </span>
                      <span className="text-[11px] text-gray-500">
                        {new Date(v.created_at).toLocaleString("id-ID")}
                      </span>
                    </div>
                    <p className="text-gray-600">
                      Catatan: {v.change_note || "-"}
                    </p>
                    <p className="text-pmr-charcoal line-clamp-2">
                      {v.snapshot?.question_text || "(Snapshot teks)"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
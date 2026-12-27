"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { IdentityMode, ParticipantData, ParticipantStep } from "@/types/pmr";
import type {
  ParticipantAnswerData,
  ParticipantExamResponse,
  SanitizedQuestion,
} from "@/types/participant-exam";

const STORAGE_TOKEN_KEY = "pmr_participant_token";
const STORAGE_DEVICE_KEY = "pmr_device_fp";

function getOrCreateDeviceFingerprint(): string {
  try {
    const existing = window.localStorage.getItem(STORAGE_DEVICE_KEY);
    if (existing && existing.trim()) return existing.trim();
    const created =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? `dev-${crypto.randomUUID()}`
        : `dev-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    window.localStorage.setItem(STORAGE_DEVICE_KEY, created);
    return created;
  } catch {
    return `dev-temp-${Date.now()}`;
  }
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function requestLockFullscreen() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      const res = el.requestFullscreen();
      if (res && typeof (res as Promise<void>).catch === "function") {
        (res as Promise<void>).catch(() => {});
      }
    }
  } catch {
    // Diabaikan jika browser HP membatasi fullscreen
  }
}

export default function ParticipantFlow() {
  const [gatePassed, setGatePassed] = useState(false);
  const [step, setStep] = useState<ParticipantStep>("intro");
  const [checkingInitialSession, setCheckingInitialSession] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sesi peserta
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [participant, setParticipant] = useState<ParticipantData | null>(null);
  const [warningCount, setWarningCount] = useState(0);
  const [lastWarning, setLastWarning] = useState<string | null>(null);

  // Status ruang tunggu
  const [waitWarning, setWaitWarning] = useState<string | null>(null);
  const [examEndedBeforeStart, setExamEndedBeforeStart] = useState(false);

  // Login PIN
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinVerifiedValue, setPinVerifiedValue] = useState("");

  // Identitas
  const [modeFromServer, setModeFromServer] = useState<IdentityMode>("internal");
  const [fullName, setFullName] = useState("");
  const [className, setClassName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [identityError, setIdentityError] = useState("");
  const [submittingIdentity, setSubmittingIdentity] = useState(false);

  // Loading video
  const [pendingStep, setPendingStep] = useState<ParticipantStep | null>(null);
  const loadingFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ujian
  const [examLoading, setExamLoading] = useState(false);
  const [examError, setExamError] = useState("");
  const [examInfo, setExamInfo] = useState<{
    id: string;
    title: string;
    duration_minutes: number;
    navigation_mode: "free" | "sequential";
    result_publication: "immediate" | "after_exam" | "manual";
  } | null>(null);
  const [questions, setQuestions] = useState<SanitizedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, ParticipantAnswerData>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [deadlineAtMs, setDeadlineAtMs] = useState<number | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [examLocked, setExamLocked] = useState(false);
  const [saveStatusText, setSaveStatusText] = useState(
    "Jawaban tersimpan otomatis ke server"
  );
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const pendingAnswersRef = useRef<Record<string, ParticipantAnswerData>>({});
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const timeExpiredHandledRef = useRef(false);

  // Hasil akhir
  const [finalSession, setFinalSession] = useState<{
    total_score: number;
    max_score: number;
    grading_status: string;
    finished_at: string | null;
  } | null>(null);
  const [finalPublication, setFinalPublication] = useState<
    "immediate" | "after_exam" | "manual"
  >("manual");

  // ================= KUNCI LAYAR / ANTI ZOOM & GESER =================
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleGesture = (e: Event) => {
      e.preventDefault();
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        ["+", "=", "-", "_", "0"].includes(e.key)
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("gesturestart", handleGesture as EventListener);
    document.addEventListener("gesturechange", handleGesture as EventListener);
    document.addEventListener("touchstart", handleTouchStart, { passive: false });
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("gesturestart", handleGesture as EventListener);
      document.removeEventListener("gesturechange", handleGesture as EventListener);
      document.removeEventListener("touchstart", handleTouchStart);
      document.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const clearLocalSession = () => {
    try {
      window.localStorage.removeItem(STORAGE_TOKEN_KEY);
    } catch {
      // abaikan
    }
    setSessionToken(null);
    setSessionId(null);
    setParticipant(null);
    setWarningCount(0);
    setLastWarning(null);
    setWaitWarning(null);
    setExamEndedBeforeStart(false);
    setFinalSession(null);
    setQuestions([]);
    setAnswers({});
    setExamInfo(null);
    setDeadlineAtMs(null);
    setRemainingSeconds(0);
    setExamLocked(false);
    timeExpiredHandledRef.current = false;
  };

  const goWithLoading = (nextStep: ParticipantStep) => {
    setPendingStep(nextStep);
    setStep("loading");
  };

  const finishLoading = useCallback(() => {
    if (loadingFallbackRef.current) {
      clearTimeout(loadingFallbackRef.current);
      loadingFallbackRef.current = null;
    }
    if (pendingStep) {
      const target = pendingStep;
      setPendingStep(null);
      setStep(target);
    }
  }, [pendingStep]);

  useEffect(() => {
    if (step !== "loading") return;
    loadingFallbackRef.current = setTimeout(() => {
      finishLoading();
    }, 10000);

    return () => {
      if (loadingFallbackRef.current) clearTimeout(loadingFallbackRef.current);
    };
  }, [step, finishLoading]);

  // Status online/offline
  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  // Pemulihan sesi saat refresh
  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const savedToken = window.localStorage.getItem(STORAGE_TOKEN_KEY);
        if (!savedToken) {
          if (active) setCheckingInitialSession(false);
          return;
        }

        const res = await fetch("/api/participant/session-status", {
          headers: { "x-participant-token": savedToken },
          cache: "no-store",
        });
        const data = await res.json();

        if (!active) return;

        if (!res.ok || !data.ok) {
          window.localStorage.removeItem(STORAGE_TOKEN_KEY);
          setCheckingInitialSession(false);
          return;
        }

        const s = data.session;
        setSessionToken(savedToken);
        setSessionId(s.id);
        setWarningCount(Number(s.warning_count || 0));
        setLastWarning(s.last_warning || null);
        setWaitWarning(data.start_warning || null);
        setExamEndedBeforeStart(Boolean(data.exam_ended_before_start));
        setParticipant({
          mode: s.identity_mode === "external" ? "external" : "internal",
          fullName: s.full_name,
          className: s.class_name || "-",
          schoolName: s.school_name || "-",
        });

        if (s.status === "exam") {
          setStep("exam");
        } else if (s.status === "finished") {
          setFinalSession({
            total_score: Number(s.total_score || 0),
            max_score: Number(s.max_score || 0),
            grading_status: s.grading_status || "pending",
            finished_at: s.finished_at || null,
          });
          setFinalPublication(data.active_exam?.result_publication || "manual");
          setStep("result");
        } else {
          setStep("waiting");
        }
      } catch {
        // abaikan
      } finally {
        if (active) setCheckingInitialSession(false);
      }
    };

    restore();
    return () => {
      active = false;
    };
  }, []);

  // Handler Gerbang Kunci Layar (Langsung & Sinkron saat diklik)
  const handleGateUnlock = () => {
    requestLockFullscreen();
    setGatePassed(true);
  };

  // Login PIN
  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    requestLockFullscreen();

    const cleaned = pinInput.trim();
    if (!cleaned) {
      setPinError("PIN wajib diisi.");
      return;
    }

    setVerifyingPin(true);
    try {
      const res = await fetch("/api/participant/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: cleaned }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setPinError(data.error || "PIN tidak valid.");
        setVerifyingPin(false);
        return;
      }

      if (data.exam_status === "ended") {
        setPinError("Sesi ujian sudah berakhir. Pendaftaran peserta ditutup.");
        setVerifyingPin(false);
        return;
      }

      setPinVerifiedValue(cleaned);
      setModeFromServer(
        data.identity_mode === "external" ? "external" : "internal"
      );
      setVerifyingPin(false);
      goWithLoading("identity");
    } catch {
      setPinError("Gagal menghubungi server. Periksa koneksi internet.");
      setVerifyingPin(false);
    }
  };

  // Daftar Identitas
  const handleSubmitIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdentityError("");
    requestLockFullscreen();

    if (!fullName.trim()) {
      setIdentityError("Nama lengkap wajib diisi.");
      return;
    }

    if (modeFromServer === "internal" && !className.trim()) {
      setIdentityError("Kelas wajib diisi untuk mode Internal.");
      return;
    }

    if (modeFromServer === "external" && !schoolName.trim()) {
      setIdentityError("Asal sekolah wajib diisi untuk mode Eksternal.");
      return;
    }

    setSubmittingIdentity(true);
    try {
      const fp = getOrCreateDeviceFingerprint();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (sessionToken) headers["x-participant-token"] = sessionToken;

      const res = await fetch("/api/participant/register", {
        method: "POST",
        headers,
        body: JSON.stringify({
          pin: pinVerifiedValue || pinInput.trim(),
          full_name: fullName.trim(),
          class_name: modeFromServer === "internal" ? className.trim() : "",
          school_name: modeFromServer === "external" ? schoolName.trim() : "",
          device_fingerprint: fp,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setIdentityError(data.error || "Gagal mendaftarkan sesi peserta.");
        setSubmittingIdentity(false);
        return;
      }

      const token = String(data.session_token);
      setSessionToken(token);
      setSessionId(String(data.session_id));
      setWaitWarning(null);
      setExamEndedBeforeStart(false);
      try {
        window.localStorage.setItem(STORAGE_TOKEN_KEY, token);
      } catch {
        // abaikan
      }

      const sess = data.session;
      setParticipant({
        mode: (sess?.identity_mode || modeFromServer) as IdentityMode,
        fullName: sess?.full_name || fullName.trim(),
        className:
          sess?.class_name || (modeFromServer === "internal" ? className.trim() : "-"),
        schoolName:
          sess?.school_name || (modeFromServer === "external" ? schoolName.trim() : "-"),
      });

      setSubmittingIdentity(false);
      goWithLoading("waiting");
    } catch {
      setIdentityError("Terjadi kesalahan jaringan saat mendaftar.");
      setSubmittingIdentity(false);
    }
  };

  // Polling Ruang Tunggu
  const pollSessionStatus = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const res = await fetch("/api/participant/session-status", {
        headers: { "x-participant-token": sessionToken },
        cache: "no-store",
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setWaitWarning(data.error || "Gagal memeriksa status sesi.");
        return;
      }

      const s = data.session;
      setWarningCount(Number(s.warning_count || 0));
      setLastWarning(s.last_warning || null);
      setWaitWarning(data.start_warning || null);
      setExamEndedBeforeStart(Boolean(data.exam_ended_before_start));

      if (s.status === "exam") {
        setStep("exam");
      } else if (s.status === "finished") {
        setFinalSession({
          total_score: Number(s.total_score || 0),
          max_score: Number(s.max_score || 0),
          grading_status: s.grading_status || "pending",
          finished_at: s.finished_at || null,
        });
        setFinalPublication(data.active_exam?.result_publication || "manual");
        setStep("result");
      } else {
        setStep("waiting");
      }
    } catch {
      // lanjut polling berikutnya
    }
  }, [sessionToken]);

  useEffect(() => {
    if (step !== "waiting" || !sessionToken) return;

    pollSessionStatus();
    const interval = setInterval(pollSessionStatus, 3000);

    const supabase = createClient();
    const channel = supabase
      .channel(`pmr-waiting-${sessionToken.slice(0, 8)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_settings" },
        () => {
          pollSessionStatus();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "participant_sessions" },
        () => {
          pollSessionStatus();
        }
      )
      .subscribe();

    const onOnline = () => pollSessionStatus();
    window.addEventListener("online", onOnline);

    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
    };
  }, [step, sessionToken, pollSessionStatus]);

  // Muat Soal Ujian
  const loadExamData = useCallback(async () => {
    if (!sessionToken) return;
    setExamLoading(true);
    setExamError("");

    try {
      const res = await fetch("/api/participant/exam", {
        headers: { "x-participant-token": sessionToken },
        cache: "no-store",
      });
      const data = (await res.json()) as ParticipantExamResponse;

      if (!res.ok || !data.ok) {
        setExamError(data.error || "Gagal memuat soal ujian.");
        setExamLoading(false);
        return;
      }

      if (data.finished) {
        if (data.session) {
          setFinalSession({
            total_score: Number(data.session.total_score || 0),
            max_score: Number(data.session.max_score || 0),
            grading_status: data.session.grading_status || "pending",
            finished_at: data.session.finished_at || null,
          });
        }
        setFinalPublication(data.exam?.result_publication || "manual");
        setStep("result");
        setExamLoading(false);
        return;
      }

      if (data.waiting) {
        setStep("waiting");
        setExamLoading(false);
        return;
      }

      setExamInfo(data.exam || null);
      setQuestions(data.questions || []);

      const restoredAnswers: Record<string, ParticipantAnswerData> = {};
      for (const ans of data.answers || []) {
        restoredAnswers[ans.question_id] = ans.answer_data;
      }
      setAnswers(restoredAnswers);

      const serverNowMs = data.server_now ? new Date(data.server_now).getTime() : Date.now();
      const offset = serverNowMs - Date.now();
      setServerOffsetMs(offset);

      if (data.deadline_at) {
        setDeadlineAtMs(new Date(data.deadline_at).getTime());
      } else {
        setDeadlineAtMs(null);
      }
      setRemainingSeconds(Number(data.remaining_seconds || 0));
      setWarningCount(Number(data.session?.warning_count || 0));
      setLastWarning(data.session?.last_warning || null);
      setExamLocked(false);
      timeExpiredHandledRef.current = false;

      const qList = data.questions || [];
      const firstUnanswered = qList.findIndex((q) => {
        const a = restoredAnswers[q.id];
        if (!a) return true;
        if (Array.isArray(a.selected_keys) && a.selected_keys.length > 0) return false;
        if (typeof a.boolean_value === "boolean") return false;
        if (typeof a.text_value === "string" && a.text_value.trim() !== "") return false;
        return true;
      });
      setCurrentIdx(firstUnanswered >= 0 ? firstUnanswered : 0);
      setSaveStatusText("Jawaban tersimpan otomatis ke server");
    } catch {
      setExamError("Terjadi kesalahan jaringan saat memuat ujian.");
    } finally {
      setExamLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    if (step !== "exam" || !sessionToken) return;
    loadExamData();
  }, [step, sessionToken, loadExamData]);

  // Autosave
  const sendAnswerToServer = useCallback(
    async (questionId: string, answerData: ParticipantAnswerData) => {
      if (!sessionToken || examLocked) return;
      try {
        const res = await fetch("/api/participant/answer", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-participant-token": sessionToken,
          },
          body: JSON.stringify({
            question_id: questionId,
            answer_data: answerData,
          }),
        });
        const data = await res.json();

        if (res.status === 409 || data?.locked) {
          setExamLocked(true);
          setSaveStatusText("Ujian telah dikunci oleh server.");
          await pollSessionStatus();
          return;
        }

        if (!res.ok || !data.ok) {
          pendingAnswersRef.current[questionId] = answerData;
          setSaveStatusText("Gagal menyimpan, akan dicoba ulang otomatis...");
          return;
        }

        delete pendingAnswersRef.current[questionId];
        const nowStr = new Date().toLocaleTimeString("id-ID");
        setSaveStatusText(`Tersimpan di server pukul ${nowStr}`);
      } catch {
        pendingAnswersRef.current[questionId] = answerData;
        setSaveStatusText("Koneksi terputus. Jawaban akan dikirim ulang saat tersambung.");
      }
    },
    [sessionToken, examLocked, pollSessionStatus]
  );

  const scheduleSaveAnswer = (
    questionId: string,
    answerData: ParticipantAnswerData,
    immediate = false
  ) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answerData }));
    pendingAnswersRef.current[questionId] = answerData;

    if (debounceTimersRef.current[questionId]) {
      clearTimeout(debounceTimersRef.current[questionId]);
    }

    if (immediate) {
      setSaveStatusText("Menyimpan jawaban ke server...");
      sendAnswerToServer(questionId, answerData);
      return;
    }

    setSaveStatusText("Menyimpan jawaban ke server...");
    debounceTimersRef.current[questionId] = setTimeout(() => {
      sendAnswerToServer(questionId, answerData);
    }, 650);
  };

  const flushPendingAnswers = useCallback(async () => {
    const pending = { ...pendingAnswersRef.current };
    const keys = Object.keys(pending);
    if (keys.length === 0) return;

    for (const k of Object.keys(debounceTimersRef.current)) {
      clearTimeout(debounceTimersRef.current[k]);
    }

    await Promise.all(keys.map((qid) => sendAnswerToServer(qid, pending[qid])));
  }, [sendAnswerToServer]);

  useEffect(() => {
    const onOnline = () => {
      flushPendingAnswers();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
    };
  }, [flushPendingAnswers]);

  // Timer Server
  useEffect(() => {
    if (step !== "exam" || deadlineAtMs === null) return;

    const interval = setInterval(() => {
      const nowServer = Date.now() + serverOffsetMs;
      const rem = Math.max(0, Math.ceil((deadlineAtMs - nowServer) / 1000));
      setRemainingSeconds(rem);

      if (rem <= 0 && !timeExpiredHandledRef.current) {
        timeExpiredHandledRef.current = true;
        setExamLocked(true);
        setSaveStatusText("Waktu ujian habis. Mengunci jawaban...");
        handleTimeExpired();
      }
    }, 1000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, deadlineAtMs, serverOffsetMs]);

  const handleTimeExpired = async () => {
    if (!sessionToken) return;
    try {
      await flushPendingAnswers();
      const res = await fetch("/api/participant/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-participant-token": sessionToken,
        },
        body: JSON.stringify({ reason: "TIME_EXPIRED" }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.session) {
        setFinalSession({
          total_score: Number(data.session.total_score || 0),
          max_score: Number(data.session.max_score || 0),
          grading_status: data.session.grading_status || "pending",
          finished_at: data.session.finished_at || null,
        });
        setFinalPublication(data.result_publication || "manual");
      }
      setStep("result");
    } catch {
      await pollSessionStatus();
    }
  };

  // Sinkronisasi berkala selama ujian (20 detik agar lebih ringan untuk 50 peserta)
  useEffect(() => {
    if (step !== "exam" || !sessionToken) return;

    const sync = async () => {
      try {
        const res = await fetch("/api/participant/session-status", {
          headers: { "x-participant-token": sessionToken },
          cache: "no-store",
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          const s = data.session;
          setWarningCount(Number(s.warning_count || 0));
          setLastWarning(s.last_warning || null);

          if (s.status === "finished" || data.exam_status === "ended") {
            setExamLocked(true);
            setFinalSession({
              total_score: Number(s.total_score || 0),
              max_score: Number(s.max_score || 0),
              grading_status: s.grading_status || "pending",
              finished_at: s.finished_at || null,
            });
            setFinalPublication(data.active_exam?.result_publication || "manual");
            setStep("result");
          }
        }
      } catch {
        // coba lagi nanti
      }
    };

    const interval = setInterval(sync, 20000);
    return () => clearInterval(interval);
  }, [step, sessionToken]);

  // Kumpulkan Jawaban Manual
  const handleConfirmFinish = async () => {
    if (!sessionToken || finishing) return;
    setFinishing(true);
    try {
      await flushPendingAnswers();
      const res = await fetch("/api/participant/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-participant-token": sessionToken,
        },
        body: JSON.stringify({ reason: "PARTICIPANT_SUBMIT" }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setExamError(data.error || "Gagal mengumpulkan jawaban.");
        setFinishing(false);
        return;
      }

      setFinalSession({
        total_score: Number(data.session?.total_score || 0),
        max_score: Number(data.session?.max_score || 0),
        grading_status: data.session?.grading_status || "pending",
        finished_at: data.session?.finished_at || null,
      });
      setFinalPublication(data.result_publication || "manual");
      setShowFinishConfirm(false);
      setStep("result");
    } catch {
      setExamError("Terjadi kesalahan jaringan saat mengumpulkan jawaban.");
    } finally {
      setFinishing(false);
    }
  };

  const activeQuestion = questions[currentIdx] || null;

  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const a = answers[q.id];
      if (!a) return false;
      if (Array.isArray(a.selected_keys) && a.selected_keys.length > 0) return true;
      if (typeof a.boolean_value === "boolean") return true;
      if (typeof a.text_value === "string" && a.text_value.trim() !== "") return true;
      return false;
    }).length;
  }, [questions, answers]);

  // Gunakan immediate = false agar hemat request saat 50 peserta bersamaan
  const handleSingleChoice = (qid: string, key: string) => {
    if (examLocked) return;
    scheduleSaveAnswer(qid, { selected_keys: [key] }, false);
  };

  const handleMultiChoice = (qid: string, key: string) => {
    if (examLocked) return;
    const current = Array.isArray(answers[qid]?.selected_keys)
      ? [...(answers[qid]?.selected_keys as string[])]
      : [];
    const exists = current.includes(key);
    const next = exists ? current.filter((k) => k !== key) : [...current, key];
    scheduleSaveAnswer(qid, { selected_keys: next }, false);
  };

  const handleTrueFalse = (qid: string, value: boolean) => {
    if (examLocked) return;
    scheduleSaveAnswer(qid, { boolean_value: value }, false);
  };

  const handleTextAnswer = (qid: string, value: string) => {
    if (examLocked) return;
    scheduleSaveAnswer(qid, { text_value: value }, false);
  };

  const fullscreenFallbackButton =
    gatePassed && !isFullscreen ? (
      <button
        type="button"
        onClick={requestLockFullscreen}
        className="fixed top-3 right-3 z-[90] px-3 py-1.5 rounded-xl bg-pmr-charcoal/90 hover:bg-black text-white text-[11px] font-semibold shadow-md border border-white/20"
      >
        🔒 Kunci Layar Penuh
      </button>
    ) : null;

  // ================= GERBANG UTAMA (WAJIB DIKLIK PERTAMA KALI) =================
  if (!gatePassed) {
    return (
      <main className="min-h-screen w-screen overflow-hidden bg-white flex flex-col items-center justify-center px-5 py-8 select-none">
        <div className="w-full max-w-md flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-3xl bg-pmr-softred border border-pmr-border flex items-center justify-center text-4xl mb-5 shadow-sm">
            🔒
          </div>

          <span className="inline-block px-3.5 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-bold border border-pmr-border">
            PMR QUIZ SMKN 2 KENDAL
          </span>

          <h1 className="text-2xl font-extrabold text-pmr-charcoal mt-4 leading-snug">
            Kunci Layar Penuh Sebelum Masuk Ujian
          </h1>
          <p className="text-xs text-gray-600 mt-2 leading-relaxed">
            Tekan tombol besar di bawah ini satu kali untuk mengunci layar penuh (mencegah zoom dan geser layar), lalu halaman ujian akan terbuka.
          </p>

          <div className="w-full mt-7 p-5 rounded-3xl bg-pmr-softred/60 border-2 border-pmr-red shadow-md">
            <button
              type="button"
              onClick={handleGateUnlock}
              className="w-full py-5 px-6 rounded-2xl bg-pmr-red hover:bg-pmr-darkred active:scale-[0.98] text-white text-base sm:text-lg font-extrabold tracking-wide shadow-lg transition-all"
            >
              🔒 KUNCI LAYAR &amp; MASUK
            </button>
            <p className="text-[11px] text-pmr-darkred font-semibold mt-3">
              Wajib diketuk 1 kali. Setelah terkunci, video pembuka akan berjalan otomatis.
            </p>
          </div>
        </div>
      </main>
    );
  }

  // TAMPILAN SETELAH GERBANG LULUS
  if (checkingInitialSession) {
    return (
      <main className="min-h-screen bg-white flex items-center justify-center px-4 select-none">
        {fullscreenFallbackButton}
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-pmr-darkred">
            Memeriksa sesi peserta...
          </p>
          <p className="text-xs text-gray-500">
            Jika sebelumnya Anda sedang berada di ruang tunggu atau ujian, sesi akan dipulihkan.
          </p>
        </div>
      </main>
    );
  }

  // 1. INTRO
  if (step === "intro") {
    return (
      <main className="h-screen w-screen overflow-hidden bg-white flex flex-col items-center justify-center px-4 py-6 select-none">
        {fullscreenFallbackButton}
        <div className="flex-1 w-full flex items-center justify-center overflow-hidden">
          <video
            src="/videos/intro.mp4"
            autoPlay
            muted
            playsInline
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onEnded={() => setStep("login-pin")}
            className="w-full max-w-4xl max-h-[78vh] object-contain bg-white mix-blend-multiply select-none"
          />
        </div>

        <div className="w-full max-w-md flex flex-col items-center pb-2">
          <button
            type="button"
            onClick={() => {
              requestLockFullscreen();
              setStep("login-pin");
            }}
            className="px-7 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-sm font-semibold transition-colors shadow-sm"
          >
            Masuk ke Halaman Login
          </button>
        </div>
      </main>
    );
  }

  // 2. LOADING
  if (step === "loading") {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 select-none overflow-hidden">
        {fullscreenFallbackButton}
        <div className="w-full max-w-lg flex flex-col items-center bg-white">
          <video
            src="/videos/loading.mp4"
            autoPlay
            muted
            playsInline
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onEnded={finishLoading}
            className="w-full h-80 object-contain bg-white mix-blend-multiply select-none"
          />
        </div>
      </main>
    );
  }

  // 3. LOGIN PIN
  if (step === "login-pin") {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-6 select-none">
        {fullscreenFallbackButton}
        <div className="w-full max-w-lg flex flex-col items-center">
          <div className="w-full h-36 sm:h-40 overflow-hidden flex items-center justify-center bg-white mb-2">
            <video
              src="/videos/header-login.mp4"
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-full object-contain bg-white mix-blend-multiply scale-[1.45] sm:scale-[1.6] select-none"
            />
          </div>

          <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-7 shadow-sm">
            <div className="text-center mb-6">
              <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
                PMR QUIZ SMKN 2 KENDAL
              </span>
              <h1 className="text-xl font-bold text-pmr-charcoal mt-3">
                Masuk dengan PIN Ujian
              </h1>
            </div>

            <form onSubmit={handleVerifyPin} className="space-y-4">
              <div>
                <label
                  htmlFor="pin"
                  className="block text-sm font-semibold text-pmr-charcoal mb-1.5"
                >
                  PIN Ujian
                </label>
                <input
                  id="pin"
                  type="password"
                  inputMode="text"
                  autoComplete="off"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Masukkan PIN dari admin"
                  className="w-full px-4 py-3 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-center tracking-widest font-bold text-lg"
                />
              </div>

              {pinError && (
                <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={verifyingPin}
                className="w-full py-3 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-60"
              >
                {verifyingPin ? "Memeriksa PIN di Server..." : "Verifikasi PIN & Lanjut"}
              </button>
            </form>
          </div>
        </div>
      </main>
    );
  }

  // 4. FORM IDENTITAS
  if (step === "identity") {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-8 select-none">
        {fullscreenFallbackButton}
        <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-7 shadow-sm">
          <div className="text-center mb-6">
            <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
              Identitas Peserta
            </span>
            <h1 className="text-xl font-bold text-pmr-charcoal mt-3">
              Lengkapi Data Peserta
            </h1>
          </div>

          <form onSubmit={handleSubmitIdentity} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: Raka Pratama"
                className="w-full px-4 py-2.5 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm"
              />
            </div>

            {modeFromServer === "internal" ? (
              <div>
                <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
                  Kelas
                </label>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Contoh: XI TKJ 1"
                  className="w-full px-4 py-2.5 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-semibold text-pmr-charcoal mb-1">
                  Asal Sekolah
                </label>
                <input
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Contoh: SMAN 1 Kendal"
                  className="w-full px-4 py-2.5 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm"
                />
              </div>
            )}

            {identityError && (
              <div className="rounded-xl bg-pmr-softred border border-pmr-border px-4 py-3 text-xs text-pmr-darkred font-medium">
                {identityError}
              </div>
            )}

            <button
              type="submit"
              disabled={submittingIdentity}
              className="w-full py-3 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-60"
            >
              {submittingIdentity ? "Mendaftarkan Sesi..." : "Masuk Ruang Tunggu"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // 5. RUANG TUNGGU
  if (step === "waiting") {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-8 select-none">
        {fullscreenFallbackButton}
        <div className="w-full max-w-xl rounded-2xl border border-pmr-border bg-white p-6 shadow-sm">
          <div className="text-center">
            <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
              Ruang Tunggu Peserta
            </span>
            <h1 className="text-xl font-bold text-pmr-charcoal mt-3">
              Menunggu Admin Memulai Ujian
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Jangan tutup atau muat ulang halaman ini. Saat Admin menekan MULAI UJIAN, Anda akan otomatis masuk ke halaman soal.
            </p>
          </div>

          {examEndedBeforeStart && (
            <div className="mt-4 rounded-xl bg-pmr-softred border border-pmr-border p-4 text-xs text-pmr-darkred space-y-2">
              <p className="font-bold">
                Ujian telah dihentikan oleh Admin sebelum Anda memulai soal.
              </p>
              <p>
                Hubungi Admin/Pembina untuk memulai sesi baru. Anda dapat membersihkan sesi di perangkat ini lalu mendaftar ulang saat ujian baru dibuka.
              </p>
              <button
                type="button"
                onClick={() => {
                  clearLocalSession();
                  setStep("intro");
                }}
                className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold"
              >
                Bersihkan Sesi &amp; Kembali ke Awal
              </button>
            </div>
          )}

          {waitWarning && !examEndedBeforeStart && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-xs text-red-800 font-medium">
              Kendala Sesi: {waitWarning}
            </div>
          )}

          {warningCount > 0 && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-xs text-red-800 font-semibold">
              Peringatan dari Admin ({warningCount}x):{" "}
              {lastWarning || "Mohon perhatikan aturan ujian."}
            </div>
          )}

          <div className="my-4 w-full h-56 overflow-hidden flex items-center justify-center bg-white">
            <video
              src="/videos/waiting.mp4"
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-full object-contain bg-white mix-blend-multiply scale-110 select-none"
            />
          </div>

          {participant && (
            <div className="bg-pmr-softred border border-pmr-border rounded-xl p-4 mb-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <p className="text-[11px] text-gray-500">Nama Peserta</p>
                  <p className="font-semibold text-pmr-charcoal">
                    {participant?.fullName || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-500">
                    {participant.mode === "internal" ? "Kelas" : "Asal Sekolah"}
                  </p>
                  <p className="font-semibold text-pmr-charcoal">
                    {participant.mode === "internal"
                      ? participant.className
                      : participant.schoolName}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-pmr-border bg-pmr-softred/50 p-4 text-xs text-gray-600 text-center space-y-1">
            <p className="font-semibold text-pmr-darkred">
              Status Koneksi: {isOnline ? "Terhubung ke Server" : "Terputus (mencoba menyambung ulang)"}
            </p>
            <p>
              Halaman ini memantau instruksi Admin secara otomatis. Tidak perlu menekan tombol apa pun selama menunggu.
            </p>
          </div>
        </div>
      </main>
    );
  }

  // 6. HALAMAN UJIAN
  if (step === "exam") {
    if (examLoading) {
      return (
        <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 select-none">
          {fullscreenFallbackButton}
          <p className="text-sm font-semibold text-pmr-darkred">
            Menyiapkan soal ujian Anda...
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Mohon tunggu, sistem memuat urutan soal dan jawaban tersimpan.
          </p>
        </main>
      );
    }

    if (examError) {
      return (
        <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 select-none">
          {fullscreenFallbackButton}
          <div className="w-full max-w-md rounded-2xl border border-pmr-border bg-white p-6 shadow-sm text-center space-y-3">
            <h2 className="text-base font-bold text-pmr-darkred">
              Gagal Memuat Ujian
            </h2>
            <p className="text-xs text-gray-600">{examError}</p>
            <button
              type="button"
              onClick={loadExamData}
              className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold"
            >
              Coba Muat Ulang
            </button>
          </div>
        </main>
      );
    }

    if (!activeQuestion || !examInfo) {
      return (
        <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 select-none">
          {fullscreenFallbackButton}
          <p className="text-sm text-gray-600">
            Daftar soal kosong. Menunggu sinkronisasi ulang...
          </p>
          <button
            type="button"
            onClick={loadExamData}
            className="mt-3 px-5 py-2 rounded-xl bg-pmr-red text-white text-xs font-semibold"
          >
            Muat Ulang Soal
          </button>
        </main>
      );
    }

    const isSequential = examInfo.navigation_mode === "sequential";
    const q = activeQuestion;
    const currentAnswer = answers[q.id] || {};
    const selectedKeys = Array.isArray(currentAnswer.selected_keys)
      ? currentAnswer.selected_keys
      : [];

    return (
      <main className="min-h-screen bg-white flex flex-col select-none">
        {fullscreenFallbackButton}
        <header className="border-b border-pmr-border bg-white px-4 lg:px-6 py-3 flex items-center justify-between sticky top-0 z-20">
          <div className="min-w-0">
            <p className="text-sm font-bold text-pmr-darkred truncate">
              {examInfo.title}
            </p>
            <p className="text-xs text-gray-500 truncate">
              {participant?.fullName || "-"} •{" "}
              {participant?.mode === "internal"
                ? participant?.className
                : participant?.schoolName || "-"}
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <p className="text-[11px] text-gray-500">Sisa Waktu (Server)</p>
              <p
                className={`text-lg font-bold font-mono ${
                  remainingSeconds <= 60 ? "text-red-600" : "text-pmr-red"
                }`}
              >
                {formatTimer(remainingSeconds)}
              </p>
            </div>

            <button
              type="button"
              disabled={examLocked || finishing}
              onClick={() => setShowFinishConfirm(true)}
              className="px-4 py-2 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              Kumpulkan Jawaban
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2 text-xs text-amber-900 font-semibold text-center">
            Koneksi internet terputus. Jawaban terakhir tetap aman dan akan dikirim ulang otomatis saat tersambung.
          </div>
        )}

        {warningCount > 0 && (
          <div className="bg-red-50 border-b border-red-300 px-4 py-2 text-xs text-red-800 font-semibold text-center">
            Peringatan Admin ({warningCount}x):{" "}
            {lastWarning || "Mohon menjaga integritas ujian."}
          </div>
        )}

        <div className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-4">
            <div className="rounded-2xl border border-pmr-border bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
                  Soal {currentIdx + 1} dari {questions.length}
                </span>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <span className="capitalize">
                    {q.type.replaceAll("_", " ")}
                  </span>
                  <span>•</span>
                  <span>{q.max_points} poin</span>
                </div>
              </div>

              {q.case_context && (
                <div className="mb-4 p-4 rounded-xl bg-pmr-softred border border-pmr-border text-xs text-pmr-charcoal">
                  <p className="font-bold text-pmr-darkred mb-1">
                    Skenario Kasus:
                  </p>
                  <p className="whitespace-pre-wrap">{q.case_context}</p>
                </div>
              )}

              {q.media_url && q.media_type === "image" && (
                <div className="mb-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={q.media_url}
                    alt="Media Soal"
                    className="max-h-72 rounded-xl border border-pmr-border object-contain"
                  />
                </div>
              )}

              {q.media_url && q.media_type === "video" && (
                <div className="mb-4">
                  <video
                    src={q.media_url}
                    controls
                    playsInline
                    className="w-full max-h-72 rounded-xl border border-pmr-border bg-black"
                  />
                </div>
              )}

              {q.media_url && q.media_type === "audio" && (
                <div className="mb-4">
                  <audio controls src={q.media_url} className="w-full" />
                </div>
              )}

              <p className="text-sm text-pmr-charcoal leading-relaxed mb-5 font-medium whitespace-pre-wrap">
                {q.question_text}
              </p>

              {["multiple_choice", "image_based", "media_based"].includes(q.type) && (
                <div className="space-y-2.5">
                  {q.options.map((opt) => {
                    const selected = selectedKeys.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={examLocked}
                        onClick={() => handleSingleChoice(q.id, opt.key)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors disabled:opacity-60 ${
                          selected
                            ? "bg-pmr-red text-white border-pmr-red font-semibold"
                            : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                        }`}
                      >
                        <span className="font-bold mr-2">{opt.key}.</span>
                        {opt.text}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === "multiple_choice_complex" && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-pmr-darkred font-semibold">
                    Pilih semua opsi yang benar (bisa lebih dari satu).
                  </p>
                  {q.options.map((opt) => {
                    const selected = selectedKeys.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={examLocked}
                        onClick={() => handleMultiChoice(q.id, opt.key)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-center justify-between disabled:opacity-60 ${
                          selected
                            ? "bg-pmr-red text-white border-pmr-red font-semibold"
                            : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                        }`}
                      >
                        <span>
                          <span className="font-bold mr-2">{opt.key}.</span>
                          {opt.text}
                        </span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${
                            selected
                              ? "bg-white text-pmr-red border-white"
                              : "border-pmr-border"
                          }`}
                        >
                          {selected ? "✓" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === "true_false" && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={examLocked}
                    onClick={() => handleTrueFalse(q.id, true)}
                    className={`py-3 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-60 ${
                      currentAnswer.boolean_value === true
                        ? "bg-pmr-red text-white border-pmr-red"
                        : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                    }`}
                  >
                    BENAR
                  </button>
                  <button
                    type="button"
                    disabled={examLocked}
                    onClick={() => handleTrueFalse(q.id, false)}
                    className={`py-3 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-60 ${
                      currentAnswer.boolean_value === false
                        ? "bg-pmr-red text-white border-pmr-red"
                        : "bg-white text-pmr-charcoal border-pmr-border hover:bg-pmr-softred"
                    }`}
                  >
                    SALAH
                  </button>
                </div>
              )}

              {q.type === "short_answer" && (
                <div>
                  <input
                    type="text"
                    disabled={examLocked}
                    value={
                      typeof currentAnswer.text_value === "string"
                        ? currentAnswer.text_value
                        : ""
                    }
                    onChange={(e) => handleTextAnswer(q.id, e.target.value)}
                    placeholder="Tulis jawaban singkat Anda di sini..."
                    className="w-full px-4 py-3 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm disabled:bg-gray-100"
                  />
                </div>
              )}

              {q.type === "essay" && (
                <div className="space-y-1.5">
                  <textarea
                    rows={5}
                    disabled={examLocked}
                    value={
                      typeof currentAnswer.text_value === "string"
                        ? currentAnswer.text_value
                        : ""
                    }
                    onChange={(e) => handleTextAnswer(q.id, e.target.value)}
                    placeholder="Tulis jawaban esai Anda secara lengkap di sini..."
                    className="w-full px-4 py-3 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm disabled:bg-gray-100"
                  />
                  <p className="text-[11px] text-gray-500">
                    Jawaban esai akan diperiksa oleh pemeriksa dengan rubrik.
                  </p>
                </div>
              )}

              {q.type === "case_study" && (
                <div className="space-y-2">
                  {q.answer_format && (
                    <p className="text-[11px] text-pmr-darkred font-semibold">
                      Format Jawaban: {q.answer_format}
                    </p>
                  )}
                  <textarea
                    rows={6}
                    disabled={examLocked}
                    value={
                      typeof currentAnswer.text_value === "string"
                        ? currentAnswer.text_value
                        : ""
                    }
                    onChange={(e) => handleTextAnswer(q.id, e.target.value)}
                    placeholder="Tulis analisis dan langkah penanganan studi kasus di sini..."
                    className="w-full px-4 py-3 rounded-xl border border-pmr-border focus:outline-none focus:ring-2 focus:ring-pmr-red text-sm disabled:bg-gray-100"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              {!isSequential ? (
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="px-5 py-2.5 rounded-xl border border-pmr-border text-sm font-semibold text-pmr-charcoal disabled:opacity-40 hover:bg-pmr-softred transition-colors"
                >
                  Sebelumnya
                </button>
              ) : (
                <span className="text-xs text-gray-500">
                  Mode berurutan: soal tidak dapat dilompati mundur.
                </span>
              )}

              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-sm font-semibold transition-colors"
                >
                  Selanjutnya
                </button>
              ) : (
                <button
                  type="button"
                  disabled={examLocked || finishing}
                  onClick={() => setShowFinishConfirm(true)}
                  className="px-5 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  Selesai &amp; Kumpulkan
                </button>
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-pmr-border bg-white p-5 shadow-sm">
              <p className="text-sm font-bold text-pmr-charcoal mb-3">
                Navigasi Soal
              </p>

              <div className="grid grid-cols-5 gap-2">
                {questions.map((item, idx) => {
                  const isCurrent = idx === currentIdx;
                  const a = answers[item.id];
                  const isAnswered =
                    Array.isArray(a?.selected_keys) && (a?.selected_keys?.length || 0) > 0
                      ? true
                      : typeof a?.boolean_value === "boolean"
                      ? true
                      : typeof a?.text_value === "string" && a.text_value.trim() !== ""
                      ? true
                      : false;

                  const baseClass = isCurrent
                    ? "bg-pmr-darkred text-white border-pmr-darkred"
                    : isAnswered
                    ? "bg-pmr-softred text-pmr-darkred border-pmr-red"
                    : "bg-white text-pmr-charcoal border-pmr-border";

                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isSequential}
                      onClick={() => {
                        if (!isSequential) setCurrentIdx(idx);
                      }}
                      className={`h-10 rounded-lg text-xs font-bold border transition-colors ${baseClass} ${
                        isSequential ? "cursor-default opacity-90" : "hover:bg-pmr-softred"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-3 border-t border-pmr-border text-xs text-gray-500 space-y-1.5">
                <p>
                  Terjawab: <strong>{answeredCount}</strong> / {questions.length}
                </p>
                <p className="text-pmr-darkred font-medium">{saveStatusText}</p>
                <p className="text-[11px]">
                  Mode Navigasi:{" "}
                  <strong>
                    {isSequential ? "Berurutan" : "Bebas"}
                  </strong>
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-pmr-softred border border-pmr-border p-4 text-xs text-gray-600">
              <span className="font-semibold text-pmr-darkred">Catatan:</span>{" "}
              Jawaban disimpan otomatis ke server setiap kali Anda memilih/mengetik. Jika koneksi terputus atau halaman dimuat ulang, sesi dan jawaban akan dipulihkan otomatis.
            </div>
          </aside>
        </div>

        {showFinishConfirm && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center px-4 z-50">
            <div className="bg-white rounded-2xl border border-pmr-border max-w-sm w-full p-6 shadow-lg">
              <h3 className="text-lg font-bold text-pmr-charcoal">
                Kumpulkan Jawaban?
              </h3>
              <p className="text-xs text-gray-600 mt-2">
                Anda telah menjawab {answeredCount} dari {questions.length} soal. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
              </p>
              <div className="flex gap-3 mt-5">
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => setShowFinishConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-pmr-border text-xs font-semibold text-pmr-charcoal hover:bg-pmr-softred disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={handleConfirmFinish}
                  className="flex-1 py-2.5 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white text-xs font-semibold disabled:opacity-50"
                >
                  {finishing ? "Mengunci..." : "Ya, Kumpulkan"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    );
  }

  // 7. HALAMAN HASIL
  return (
    <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-10 select-none">
      {fullscreenFallbackButton}
      <div className="w-full max-w-lg rounded-2xl border border-pmr-border bg-white p-8 shadow-sm text-center">
        <span className="inline-block px-3 py-1 rounded-full bg-pmr-softred text-pmr-darkred text-xs font-semibold border border-pmr-border">
          Halaman Hasil Ujian
        </span>
        <h1 className="text-2xl font-bold text-pmr-charcoal mt-3">
          Jawaban Berhasil Dikumpulkan
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Sesi ujian Anda telah dikunci di server. Terima kasih telah mengerjakan kuis PMR.
        </p>

        {participant && (
          <div className="my-6 bg-pmr-softred border border-pmr-border rounded-xl p-4 text-left text-sm space-y-2">
            <p>
              <span className="text-gray-500 text-xs block">Nama Peserta:</span>
              <span className="font-bold text-pmr-charcoal">
                {participant.fullName}
              </span>
            </p>
            <p>
              <span className="text-gray-500 text-xs block">
                {participant.mode === "internal" ? "Kelas" : "Asal Sekolah"}:
              </span>
              <span className="font-semibold text-pmr-charcoal">
                {participant.mode === "internal"
                  ? participant.className
                  : participant.schoolName}
              </span>
            </p>

            {finalSession?.grading_status === "needs_manual" ? (
              <p>
                <span className="text-gray-500 text-xs block">Status Penilaian:</span>
                <span className="font-semibold text-pmr-darkred">
                  Menunggu Koreksi Pemeriksa (Jawaban Esai / Studi Kasus)
                </span>
              </p>
            ) : finalPublication === "immediate" ? (
              <p>
                <span className="text-gray-500 text-xs block">Nilai Otomatis:</span>
                <span className="font-bold text-pmr-darkred text-lg">
                  {finalSession?.total_score ?? 0} / {finalSession?.max_score ?? 0}
                </span>
              </p>
            ) : (
              <p>
                <span className="text-gray-500 text-xs block">Status Nilai:</span>
                <span className="font-semibold text-pmr-darkred">
                  Menunggu Publikasi Nilai oleh Admin
                </span>
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(
                "Keluar dari tampilan hasil dan bersihkan sesi di perangkat ini? (Sesi ujian Anda di server sudah terkunci aman)."
              )
            ) {
              clearLocalSession();
              setStep("intro");
            }
          }}
          className="w-full py-3 rounded-xl bg-pmr-red hover:bg-pmr-darkred text-white font-semibold text-sm transition-colors"
        >
          Selesai &amp; Kembali ke Halaman Awal
        </button>
      </div>
    </main>
  );
}
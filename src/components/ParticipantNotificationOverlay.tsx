"use client";

import React, { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface ParticipantNotification {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "urgent";
  created_at: string;
}

const SEEN_KEY = "pmr_seen_notifications_v1";
const TOKEN_KEY = "pmr_participant_token";

const SEVERITY_STYLE: Record<string, string> = {
  info: "bg-pmr-softred border-pmr-red text-pmr-darkred",
  warning: "bg-amber-50 border-amber-400 text-amber-900",
  urgent: "bg-red-600 border-red-800 text-white",
};

export default function ParticipantNotificationOverlay() {
  const [queue, setQueue] = useState<ParticipantNotification[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SEEN_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          seenRef.current = new Set(arr.map((x) => String(x)));
        }
      }
    } catch {
      // abaikan
    }
    initializedRef.current = true;
  }, []);

  const fetchNotifications = async () => {
    try {
      const token = window.localStorage.getItem(TOKEN_KEY);
      if (!token) return;

      const res = await fetch("/api/participant/notifications", {
        headers: { "x-participant-token": token },
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return;

      const list: ParticipantNotification[] = data.notifications || [];
      const fresh = list.filter((n) => !seenRef.current.has(n.id));

      if (fresh.length > 0) {
        for (const item of fresh) {
          seenRef.current.add(item.id);
        }
        try {
          window.localStorage.setItem(
            SEEN_KEY,
            JSON.stringify(Array.from(seenRef.current).slice(-200))
          );
        } catch {
          // abaikan
        }
        setQueue((prev) => [...prev, ...fresh.slice(0, 3)]);
      }
    } catch {
      // abaikan
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 3000);

    const supabase = createClient();
    const channel = supabase
      .channel("pmr-participant-notif-overlay")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "exam_notifications" },
        () => {
          fetchNotifications();
        }
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, []);

  if (queue.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[100] w-full max-w-sm space-y-2 px-4 sm:px-0 pointer-events-none">
      {queue.map((item) => (
        <div
          key={item.id}
          className={`pointer-events-auto rounded-2xl border-2 shadow-xl p-4 text-xs transition-all ${
            SEVERITY_STYLE[item.severity] || SEVERITY_STYLE.info
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-sm">{item.title}</p>
              <p className="mt-1 leading-relaxed opacity-95">{item.message}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setQueue((prev) => prev.filter((x) => x.id !== item.id))
              }
              className="px-2 py-0.5 rounded-lg border border-current/30 font-bold hover:opacity-80 shrink-0"
            >
              Tutup
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
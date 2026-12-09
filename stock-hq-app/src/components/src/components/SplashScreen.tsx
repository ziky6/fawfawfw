"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";

interface Props {
  subtitle?: string;
  accentVar?: string;
}

export function SplashScreen({
  subtitle = "看清买点，拿稳好公司 · Make Wealth Simple",
  accentVar = "var(--green)",
}: Props) {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [playId, setPlayId] = useState(0);
  const hiddenAtRef = useRef<number>(0);
  const t1Ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t2Ref = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (t1Ref.current) clearTimeout(t1Ref.current);
    if (t2Ref.current) clearTimeout(t2Ref.current);
    t1Ref.current = null;
    t2Ref.current = null;
  }, []);

  const triggerPlay = useCallback(() => {
    clearTimers();
    setPlayId((n) => n + 1);
    setLeaving(false);
    setVisible(true);
    t1Ref.current = setTimeout(() => setLeaving(true), 1650);
    t2Ref.current = setTimeout(() => setVisible(false), 2200);
  }, [clearTimers]);

  // Play on every fresh load AND whenever returning to the PWA App from background (>= 2s away)
  useEffect(() => {
    triggerPlay();

    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible") {
        if (hiddenAtRef.current > 0 && Date.now() - hiddenAtRef.current >= 2000) {
          hiddenAtRef.current = 0;
          triggerPlay();
        }
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) triggerPlay();
    };

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearTimers();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [triggerPlay, clearTimers]);

  if (!visible) return null;

  const dismiss = () => {
    clearTimers();
    setLeaving(true);
    t2Ref.current = setTimeout(() => setVisible(false), 400);
  };

  return (
    <div
      key={playId}
      onClick={dismiss}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 cursor-pointer select-none overflow-hidden"
      style={{
        background: "#000000",
        opacity: leaving ? 0 : 1,
        transform: leaving ? "scale(1.03)" : "scale(1)",
        transition:
          "opacity 520ms cubic-bezier(0.22, 1, 0.36, 1), transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    >
      {/* Ambient breathing aurora glow on pure black */}
      <div
        className="pointer-events-none absolute w-[420px] h-[420px] rounded-full blur-[120px] splash-glow"
        style={{
          background: `radial-gradient(circle, color-mix(in srgb, ${accentVar} 42%, transparent) 0%, transparent 70%)`,
        }}
      />

      <div className="relative flex flex-col items-center text-center space-y-6 max-w-md">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center splash-emblem"
          style={{
            background: "#0d0d0d",
            border: `1px solid color-mix(in srgb, ${accentVar} 45%, #262626)`,
            boxShadow: `0 16px 44px -12px color-mix(in srgb, ${accentVar} 55%, transparent)`,
          }}
        >
          <svg viewBox="0 0 40 40" className="w-9 h-9" fill="none">
            <path
              d="M7 27 L15 19 L21 23 L33 11"
              stroke={accentVar}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="splash-line-draw"
            />
            <path
              d="M26 11 H33 V18"
              stroke={accentVar}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="splash-arrow-draw"
            />
          </svg>
        </div>

        <div className="space-y-2.5">
          <h1
            className="text-3xl sm:text-4xl font-semibold tracking-tight splash-title"
            style={{ color: "#ffffff", letterSpacing: "0.04em" }}
          >
            让赚钱，变得简单
          </h1>
          <p
            className="text-xs sm:text-sm tracking-wide splash-sub"
            style={{ color: "#9ca3af" }}
          >
            {subtitle}
          </p>
        </div>

        <div
          className="w-36 h-[2px] rounded-full overflow-hidden mt-2"
          style={{ background: "rgba(255,255,255,0.14)" }}
        >
          <div
            className="h-full rounded-full splash-bar"
            style={{
              background: `linear-gradient(90deg, transparent, ${accentVar}, #f59e0b)`,
            }}
          />
        </div>
      </div>

      <div
        className="absolute bottom-8 text-[11px] tracking-wider splash-sub"
        style={{ color: "#6b7280" }}
      >
        轻触任意位置进入
      </div>
    </div>
  );
}

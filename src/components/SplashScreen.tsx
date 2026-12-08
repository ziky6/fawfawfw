"use client";
import React, { useEffect, useState } from "react";

interface Props {
  subtitle?: string;
  accentVar?: string;
}

export function SplashScreen({
  subtitle = "看清买点，拿稳好公司 · Make Wealth Simple",
  accentVar = "var(--green)",
}: Props) {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("ws_hq_splash_seen") === "1") return;
      sessionStorage.setItem("ws_hq_splash_seen", "1");
    } catch {}
    setVisible(true);
    const t1 = setTimeout(() => setLeaving(true), 1750);
    const t2 = setTimeout(() => setVisible(false), 2300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setLeaving(true);
    setTimeout(() => setVisible(false), 420);
  };

  return (
    <div
      onClick={dismiss}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 cursor-pointer select-none overflow-hidden"
      style={{
        background: "#000000",
        opacity: leaving ? 0 : 1,
        transform: leaving ? "scale(1.03)" : "scale(1)",
        transition: "opacity 560ms cubic-bezier(0.22, 1, 0.36, 1), transform 560ms cubic-bezier(0.22, 1, 0.36, 1)",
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
        {/* Minimalist rising-curve emblem */}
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

        {/* Main Slogan */}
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

        {/* Ultra-thin luminous progress line */}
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

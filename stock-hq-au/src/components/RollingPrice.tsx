"use client";

import React, { useEffect, useRef, useState } from "react";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function RollingPrice({
  value,
  prefix = "$",
  className = "",
}: {
  value: number;
  prefix?: string;
  className?: string;
}) {
  const prevRef = useRef<number>(value);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    if (prevRef.current !== value) {
      setFlash(value > prevRef.current ? "up" : "down");
      prevRef.current = value;
      const t = setTimeout(() => setFlash(null), 700);
      return () => clearTimeout(t);
    }
  }, [value]);

  const formatted =
    prefix +
    Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return (
    <span
      className={`inline-flex items-baseline tabular-nums leading-none ${className}`}
      style={{
        color: flash === "up" ? "var(--green)" : flash === "down" ? "var(--red)" : undefined,
        transition: "color 0.35s ease",
      }}
    >
      {formatted.split("").map((ch, idx) => {
        if (ch >= "0" && ch <= "9") {
          const d = Number(ch);
          return (
            <span
              key={`slot-${formatted.length - idx}`}
              className="inline-block overflow-hidden align-baseline"
              style={{ height: "1.15em", lineHeight: "1.15em" }}
            >
              <span
                className="flex flex-col"
                style={{
                  transform: `translateY(-${d * 1.15}em)`,
                  transition: "transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {DIGITS.map((n) => (
                  <span key={n} style={{ height: "1.15em", lineHeight: "1.15em" }}>
                    {n}
                  </span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={`ch-${formatted.length - idx}-${ch}`} style={{ lineHeight: "1.15em" }}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}

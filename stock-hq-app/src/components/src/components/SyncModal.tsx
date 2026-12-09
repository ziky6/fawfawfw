"use client";
import React, { useState } from "react";
import type { Holding } from "@/lib/defaults";
import type { RegionCode } from "@/lib/regions";

export interface SyncBundle {
  holdings: Holding[];
  favorites: string[];
  region?: RegionCode;
  cycles?: string | null;
  params?: string | null;
  updatedAt?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  bundle: SyncBundle;
  onImport: (data: SyncBundle) => void;
  syncKey: string;
  onChangeSyncKey: (k: string) => void;
  cloudStatus: string;
  onPullNow: () => Promise<void>;
  onPushNow: () => Promise<void>;
}

function encodeBundle(b: SyncBundle): string {
  const json = JSON.stringify(b);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((x) => {
    bin += String.fromCharCode(x);
  });
  return "SHQ1:" + btoa(bin);
}

function decodeBundle(code: string): SyncBundle | null {
  try {
    const trimmed = code.trim();
    const raw = trimmed.startsWith("SHQ1:") ? trimmed.slice(5) : trimmed;
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || (!Array.isArray(parsed.holdings) && !Array.isArray(parsed.favorites))) {
      return null;
    }
    return parsed as SyncBundle;
  } catch {
    return null;
  }
}

export function SyncModal({
  open,
  onClose,
  bundle,
  onImport,
  syncKey,
  onChangeSyncKey,
  cloudStatus,
  onPullNow,
  onPushNow,
}: Props) {
  const [tab, setTab] = useState<"code" | "cloud">("code");
  const [pasteVal, setPasteVal] = useState("");
  const [msg, setMsg] = useState("");
  const [keyDraft, setKeyDraft] = useState(syncKey);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      const code = encodeBundle(bundle);
      await navigator.clipboard.writeText(code);
      setMsg("✅ 已复制同步码！发到微信/备忘录，在电脑或 iPad 粘贴即可 1 秒同步。");
    } catch {
      setMsg("复制失败，请手动全选下方同步码复制。");
    }
  };

  const handleImport = () => {
    const decoded = decodeBundle(pasteVal);
    if (!decoded) {
      setMsg("❌ 同步码格式不对，请确认完整复制了 SHQ1: 开头的全部内容。");
      return;
    }
    onImport(decoded);
    setPasteVal("");
    setMsg("✅ 导入成功！持仓、收藏与战绩记录已同步到当前设备。");
  };

  const handleSaveCloud = async () => {
    const cleaned = keyDraft.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (cleaned.length < 4) {
      setMsg("❌ 口令至少需要 4 位英文/数字（如 yan-6688）。");
      return;
    }
    onChangeSyncKey(cleaned);
    setBusy(true);
    setMsg("");
    try {
      await onPushNow();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-base font-semibold">☁️ 多设备同步（手机 · PC · iPad）</div>
            <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
              同步你的全部持仓、收藏、货币设置与真实战绩记录
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-full text-xs cursor-pointer"
            style={{ background: "color-mix(in srgb, var(--fg) 8%, transparent)", color: "var(--muted)" }}
          >
            ✕ 关闭
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl" style={{ background: "color-mix(in srgb, var(--fg) 6%, transparent)" }}>
          <button
            type="button"
            onClick={() => {
              setTab("code");
              setMsg("");
            }}
            className="py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={tab === "code" ? { background: "var(--fg)", color: "var(--bg)" } : { color: "var(--muted)" }}
          >
            📋 一键同步码（免配置）
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("cloud");
              setMsg("");
            }}
            className="py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={tab === "cloud" ? { background: "var(--fg)", color: "var(--bg)" } : { color: "var(--muted)" }}
          >
            ☁️ 实时自动云同步
          </button>
        </div>

        {tab === "code" ? (
          <div className="space-y-3.5">
            <div className="rounded-xl p-3.5 space-y-2.5" style={{ background: "color-mix(in srgb, var(--fg) 3.5%, transparent)", border: "1px solid var(--border)" }}>
              <div className="text-xs font-semibold">1. 导出本机数据到其他设备</div>
              <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                当前包含 {bundle.holdings.length} 只持仓 · {bundle.favorites.length} 只收藏
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="w-full py-2.5 rounded-full text-xs font-semibold cursor-pointer"
                style={{ background: "var(--fg)", color: "var(--bg)" }}
              >
                📋 一键复制同步码
              </button>
            </div>

            <div className="rounded-xl p-3.5 space-y-2.5" style={{ background: "color-mix(in srgb, var(--fg) 3.5%, transparent)", border: "1px solid var(--border)" }}>
              <div className="text-xs font-semibold">2. 粘贴其他设备的同步码导入</div>
              <textarea
                rows={3}
                value={pasteVal}
                onChange={(e) => setPasteVal(e.target.value)}
                placeholder="在此粘贴 SHQ1:... 同步码"
                className="w-full rounded-xl p-2.5 text-xs focus:outline-none"
                style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--fg)" }}
              />
              <button
                type="button"
                onClick={handleImport}
                disabled={!pasteVal.trim()}
                className="w-full py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-40"
                style={{ background: "var(--green)", color: "#fff" }}
              >
                ⬇️ 立即导入覆盖本机
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-xl p-3.5 space-y-2.5" style={{ background: "color-mix(in srgb, var(--fg) 3.5%, transparent)", border: "1px solid var(--border)" }}>
              <div className="text-xs font-semibold">专属同步口令（三端填同一个口令即可自动同步）</div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="例如：yan-6688（英文/数字）"
                  className="flex-1 rounded-xl px-3 py-2 text-xs focus:outline-none"
                  style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--fg)" }}
                />
                <button
                  type="button"
                  onClick={handleSaveCloud}
                  disabled={busy}
                  className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={{ background: "var(--fg)", color: "var(--bg)" }}
                >
                  {busy ? "同步中…" : "绑定并上传"}
                </button>
              </div>
              {syncKey && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onPullNow}
                    className="flex-1 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                    style={{ border: "1px solid var(--border)", color: "var(--fg)" }}
                  >
                    ⬇️ 从云端拉取最新
                  </button>
                  <button
                    type="button"
                    onClick={onPushNow}
                    className="flex-1 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                    style={{ border: "1px solid var(--border)", color: "var(--fg)" }}
                  >
                    ⬆️ 立即上传到云端
                  </button>
                </div>
              )}
              {cloudStatus && (
                <div className="text-xs leading-relaxed pt-1" style={{ color: "var(--muted)" }}>
                  状态：{cloudStatus}
                </div>
              )}
            </div>

            <div className="rounded-xl p-3.5 space-y-1.5 text-[11px] leading-relaxed" style={{ background: "color-mix(in srgb, var(--fg) 2.5%, transparent)", border: "1px dashed var(--border)", color: "var(--muted)" }}>
              <div className="font-semibold" style={{ color: "var(--fg)" }}>如何 2 分钟开启免费实时云同步？</div>
              <div>1. 去免费注册 <b>Upstash (upstash.com)</b> → 新建一个免费 Redis 数据库；</div>
              <div>2. 复制 REST URL 和 REST TOKEN，填到 Netlify / Vercel 的环境变量里：</div>
              <div className="font-mono text-[10px] pt-0.5">
                UPSTASH_REDIS_REST_URL<br />
                UPSTASH_REDIS_REST_TOKEN
              </div>
              <div>填完重新部署一次，手机/PC/iPad 输入同一个口令即可全自动实时同步！</div>
            </div>
          </div>
        )}

        {msg && (
          <div className="text-xs font-medium leading-relaxed px-3 py-2 rounded-xl" style={{ background: "color-mix(in srgb, var(--fg) 6%, transparent)" }}>
            {msg}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Info,
  Monitor,
  ShieldCheck,
} from "lucide-react";
import { motion } from "motion/react";
import {
  FALLBACK_MANIFEST,
  detectRecommendedPlatform,
  fetchDownloadsManifest,
  formatBytes,
  formatReleaseDate,
  type DownloadsManifest,
  type InstallerEntry,
} from "@/lib/downloads";
import { siteConfig } from "@/lib/metadata";

const ease = [0.16, 1, 0.3, 1] as const;

function InstallerCard({
  item,
  recommended,
  index,
}: {
  item: InstallerEntry;
  recommended: boolean;
  index: number;
}): ReactNode {
  const [copiedHash, setCopiedHash] = useState(false);

  const hasValidHash =
    Boolean(item.sha256) && !item.sha256.includes("SHA256SUMS");

  const handleCopyHash = async (): Promise<void> => {
    if (!hasValidHash) return;
    try {
      await navigator.clipboard.writeText(item.sha256);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: 0.1 * index, ease }}
      className={`relative flex flex-col p-6 sm:p-8 rounded-md border bg-background transition-shadow ${
        recommended
          ? "border-[#2563eb] shadow-xl hover:shadow-2xl ring-1 ring-[#2563eb]/20"
          : "border-border shadow-sm hover:shadow-lg"
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-[18px] font-bold tracking-[-0.01em] text-foreground">{item.label}</h3>
          <p className="text-[13px] font-normal text-foreground/55 mt-1 tracking-[0.01em]">
            {item.requirement}
          </p>
        </div>
        {recommended && (
          <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-[0.02em] bg-[#0066ff]/10 text-[#0066ff] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]">
            推荐当前系统
          </span>
        )}
      </div>

      <div className="mb-5">
        <p className="text-[13px] font-medium text-foreground/80 break-all tracking-[0.01em]">
          {item.fileName}
        </p>
        <p className="text-xs font-normal text-foreground/50 mt-1.5 tabular-nums tracking-[0.01em]">
          安装包体积：{formatBytes(item.size)}
        </p>
      </div>

      <div className="mb-6 flex-1">
        <div className="rounded-md bg-muted border border-border/60 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-foreground/45">
              SHA-256
            </span>
            {hasValidHash && (
              <button
                type="button"
                onClick={handleCopyHash}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground/55 hover:text-foreground transition-colors cursor-pointer"
              >
                {copiedHash ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    复制
                  </>
                )}
              </button>
            )}
          </div>
          <p className="text-[11px] font-normal tabular-nums text-foreground/65 break-all leading-[1.65]">
            {item.sha256 || "查看 SHA256SUMS.txt"}
          </p>
        </div>
      </div>

      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`group inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-[14px] font-semibold tracking-[0.02em] transition-all duration-150 active:scale-[0.97] ${
          recommended
            ? "bg-[#0066ff] text-white hover:bg-[#0052cc]"
            : "bg-foreground text-background hover:bg-foreground/90"
        }`}
      >
        <Download className="w-4 h-4" />
        下载 {item.platform === "windows" ? ".exe" : ".dmg"}
      </a>
    </motion.div>
  );
}

export function Pricing(): ReactNode {
  const [manifest, setManifest] =
    useState<DownloadsManifest>(FALLBACK_MANIFEST);
  const [recommendedId, setRecommendedId] = useState<string | null>(null);

  useEffect(() => {
    setRecommendedId(detectRecommendedPlatform());
    let active = true;
    fetchDownloadsManifest().then((data) => {
      if (active) setManifest(data);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section
      id="download"
      className="relative w-full bg-background py-24 sm:py-32"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="flex flex-col items-center text-center mb-14">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, ease }}
            className="inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-full border border-border bg-muted/60 text-xs font-normal tracking-[0.02em] text-foreground/60 mb-6"
          >
            <Monitor className="w-3.5 h-3.5 text-[#0066ff] dark:text-[#60a5fa]" />
            <span>
              当前版本：
              <strong className="text-foreground font-semibold tabular-nums">
                v{manifest.version}
              </strong>
            </span>
            <span className="text-foreground/25">·</span>
            <span className="tabular-nums">发布日期：{formatReleaseDate(manifest.pubDate)}</span>
            <span className="text-foreground/25">·</span>
            <span>公开测试版 (Preview)</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1, ease }}
            className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-[1.24] tracking-[-0.025em] text-foreground"
          >
            下载 IkunD 桌面客户端
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.15, ease }}
            className="mt-4 max-w-2xl text-[15px] sm:text-[16px] font-light text-foreground/60 leading-[1.85] tracking-[0.015em]"
          >
            {manifest.notes}
          </motion.p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {manifest.installers.map((item, index) => (
            <InstallerCard
              key={item.id}
              item={item}
              recommended={item.id === recommendedId}
              index={index}
            />
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-md border border-border bg-muted/40 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0066ff] dark:text-[#60a5fa] shrink-0" />
            <span>{manifest.signingStatus}</span>
          </div>
          <div className="flex items-center gap-5">
            <a
              href={manifest.checksumsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-foreground/80 hover:text-foreground transition-colors"
            >
              SHA256SUMS.txt
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={siteConfig.releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-foreground/80 hover:text-foreground transition-colors"
            >
              全部历史版本
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Preview First-Run Guide for macOS & Windows */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.15, ease }}
          className="mt-6 rounded-md border border-border bg-muted/30 p-6 sm:p-7"
        >
          <div className="flex items-center gap-2.5 mb-4">
            <Info className="w-4 h-4 text-[#0066ff] dark:text-[#60a5fa] shrink-0" />
            <h3 className="text-[14px] font-semibold tracking-[0.01em] text-foreground">
              公开测试版（Preview）首次打开说明
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px] font-normal text-foreground/60 leading-[1.85] tracking-[0.01em]">
            <div className="space-y-2">
              <p className="text-[13.5px] font-semibold text-foreground/90">
                macOS 首次提示「无法验证开发者 / 已损坏」
              </p>
              <p>
                公开测试版尚未接入 Apple Developer ID 公证，安装后如遇系统拦截：打开{" "}
                <strong className="font-semibold text-foreground">
                  系统设置 → 隐私与安全性
                </strong>
                ，在底部找到 IkunD 提示并点击{" "}
                <strong className="font-semibold text-foreground">「仍要打开」</strong>
                ；或在终端执行：
              </p>
              <code className="block rounded bg-background border border-border px-3 py-2 text-[12px] font-medium text-foreground/85 select-all tracking-[0.01em]">
                xattr -cr /Applications/IkunD.app
              </code>
            </div>
            <div className="space-y-2">
              <p className="text-[13.5px] font-semibold text-foreground/90">
                Windows 首次提示 SmartScreen 保护
              </p>
              <p>
                若 Windows Defender SmartScreen 弹出蓝色提示窗口，点击窗口中的{" "}
                <strong className="font-semibold text-foreground">「更多信息」</strong> →{" "}
                <strong className="font-semibold text-foreground">「仍要运行」</strong>{" "}
                即可继续安装。所有安装包均可与上方{" "}
                <span className="font-semibold text-foreground">SHA-256</span>{" "}
                摘要核对完整性。
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

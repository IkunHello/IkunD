"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  MessageCircle,
  PlayCircle,
  QrCode,
} from "lucide-react";
import { motion } from "motion/react";
import { siteConfig } from "@/lib/metadata";

const ease = [0.16, 1, 0.3, 1] as const;

export function SectionDownload(): ReactNode {
  const [copiedKeyword, setCopiedKeyword] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });

  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  const handleCopyKeyword = async () => {
    try {
      await navigator.clipboard.writeText(siteConfig.communityKeyword);
      setCopiedKeyword(true);
      setTimeout(() => setCopiedKeyword(false), 2000);
    } catch {
      setCopiedKeyword(false);
    }
  };

  return (
    <section
      id="download"
      onMouseMove={handleMouseMove}
      className="relative w-full overflow-hidden bg-[#2563EB] text-white py-24 sm:py-32"
    >
      {/* Lightweight Mouse Highlight */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(600px circle at ${mousePos.x}% ${mousePos.y}%, rgba(255,255,255,0.18), transparent 65%)`,
        }}
        aria-hidden="true"
      />

      {/* Architectural Frame Echoing Hero */}
      <div className="relative mx-auto max-w-270 px-6 sm:px-8">
        <div className="relative border border-white/15 px-6 sm:px-12 py-14 sm:py-16">
          <div className="absolute -left-0.75 -top-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -right-0.75 -top-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -left-0.75 -bottom-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -right-0.75 -bottom-0.75 w-1.5 h-1.5 bg-white" />

          <div className="text-left lg:text-center max-w-2xl lg:mx-auto">
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease }}
              className="text-3xl sm:text-5xl md:text-[2.875rem] font-bold leading-[1.22] tracking-[-0.03em] text-white"
            >
              下一份作品，从 IkunD 开始
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.1, ease }}
              className="mt-4 text-[15px] sm:text-[16px] font-light text-white/80 leading-[1.85] tracking-[0.015em]"
            >
              加入 AI 设计师交流社群，获取最新功能演示、保姆级配置教程与版本动态。
            </motion.p>
          </div>

          {/* Two Symmetrical Channel Cards: WeChat Official Account & Bilibili */}
          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left Card: WeChat Official Account */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.55, ease }}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 rounded-sm border border-white/20 bg-white/10 backdrop-blur-xs p-6 sm:p-7 hover:bg-white/14 transition-colors"
            >
              <div className="flex flex-col justify-between flex-1 min-w-0">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-white">
                    <MessageCircle className="w-3.5 h-3.5" />
                    微信公众号
                  </span>
                  <h3 className="mt-4 text-[20px] font-bold tracking-[-0.01em] text-white">
                    关注【{siteConfig.wechatName}】
                  </h3>
                  <p className="mt-2 text-[13.5px] font-light leading-[1.8] text-white/80">
                    微信扫码关注，回复「{siteConfig.communityKeyword}」进设计师社群、领云端部署教程与网盘安装包。
                  </p>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={handleCopyKeyword}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-white/95 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {copiedKeyword ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        已复制回复词：{siteConfig.communityKeyword}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        复制回复词：{siteConfig.communityKeyword}
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-center">
                <div className="h-32 w-32 sm:h-36 sm:w-36 rounded-md bg-white p-2 shadow-lg flex items-center justify-center">
                  {siteConfig.wechatQrSrc ? (
                    <img
                      src={siteConfig.wechatQrSrc}
                      alt={`公众号 ${siteConfig.wechatName} 二维码`}
                      width={136}
                      height={136}
                      className="h-full w-full object-contain rounded-xs"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-dashed border-[#2563EB]/30 bg-[#F8FAFC] px-2 text-center">
                      <QrCode className="w-7 h-7 text-[#2563EB]/50 mb-1.5" />
                      <span className="text-[11px] font-semibold text-[#1E293B]">
                        公众号二维码
                      </span>
                      <span className="mt-0.5 text-[10px] text-[#64748B]">
                        扫码关注
                      </span>
                    </div>
                  )}
                </div>
                <span className="mt-2 text-[11px] font-normal text-white/75">
                  微信扫一扫关注
                </span>
              </div>
            </motion.div>

            {/* Right Card: Bilibili Official Channel */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.55, delay: 0.1, ease }}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 rounded-sm border border-white/20 bg-white/10 backdrop-blur-xs p-6 sm:p-7 hover:bg-white/14 transition-colors"
            >
              <div className="flex flex-col justify-between flex-1 min-w-0">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-white">
                    <PlayCircle className="w-3.5 h-3.5" />
                    哔哩哔哩 · B站
                  </span>
                  <h3 className="mt-4 text-[20px] font-bold tracking-[-0.01em] text-white">
                    关注官方 B 站账号
                  </h3>
                  <p className="mt-2 text-[13.5px] font-light leading-[1.8] text-white/80">
                    扫码或点击直达 B 站，观看 IkunD 实操教程、AI 设计案例与版本更新演示视频。
                  </p>
                </div>

                <div className="mt-5">
                  <a
                    href={siteConfig.bilibiliUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-white/95 active:scale-[0.98] transition-all"
                  >
                    前往 B 站主页
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-center">
                <div className="h-32 w-32 sm:h-36 sm:w-36 rounded-md bg-white p-2 shadow-lg flex items-center justify-center">
                  {siteConfig.bilibiliQrSrc ? (
                    <img
                      src={siteConfig.bilibiliQrSrc}
                      alt="B 站官方账号二维码"
                      width={136}
                      height={136}
                      className="h-full w-full object-contain rounded-xs"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-dashed border-[#2563EB]/30 bg-[#F8FAFC] px-2 text-center">
                      <QrCode className="w-7 h-7 text-[#2563EB]/50 mb-1.5" />
                      <span className="text-[11px] font-semibold text-[#1E293B]">
                        B 站二维码
                      </span>
                      <span className="mt-0.5 text-[10px] text-[#64748B]">
                        扫码或点击跳转
                      </span>
                    </div>
                  )}
                </div>
                <span className="mt-2 text-[11px] font-normal text-white/75">
                  B 站 App 扫码关注
                </span>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}

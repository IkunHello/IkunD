"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, Copy, Download, QrCode, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { siteConfig } from "@/lib/metadata";

type CommunityModalContextValue = {
  openModal: () => void;
  closeModal: () => void;
};

const CommunityModalContext = createContext<CommunityModalContextValue | null>(
  null
);

export function useCommunityModal(): CommunityModalContextValue {
  const ctx = useContext(CommunityModalContext);
  if (!ctx) {
    throw new Error(
      "useCommunityModal must be used within CommunityModalProvider"
    );
  }
  return ctx;
}

export function CommunityModalProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const openModal = useCallback(() => {
    if (typeof document !== "undefined") {
      triggerRef.current = document.activeElement as HTMLElement | null;
    }
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setCopied(false);
    requestAnimationFrame(() => {
      triggerRef.current?.focus?.();
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, closeModal]);

  const handleCopyKeyword = async () => {
    try {
      await navigator.clipboard.writeText(siteConfig.communityKeyword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <CommunityModalContext.Provider value={{ openModal, closeModal }}>
      {children}
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-2000 flex items-center justify-center p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="community-modal-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 bg-black/55 backdrop-blur-md"
              onClick={closeModal}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-background p-6 sm:p-8 shadow-2xl text-foreground"
            >
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeModal}
                aria-label="关闭弹窗"
                className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-foreground/60 hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="pr-8">
                <p className="text-xs font-semibold tracking-[0.12em] text-accent">
                  官方使用教程
                </p>
                <h2
                  id="community-modal-title"
                  className="mt-2 text-xl sm:text-2xl font-bold tracking-[-0.02em] text-foreground"
                >
                  扫码关注公众号，查看完整教程
                </h2>
                <p className="mt-2.5 text-[14px] text-foreground/65 leading-[1.75]">
                  微信扫码关注公众号【{siteConfig.wechatName}】，回复「
                  {siteConfig.communityKeyword}
                  」即可查看官方使用教程、云端部署指南与设计师社群入口。
                </p>
              </div>

              <div className="mt-6 flex flex-col items-center rounded-xl border border-border bg-muted/60 p-5 text-center">
                {siteConfig.wechatQrSrc ? (
                  <>
                    <img
                      src={siteConfig.wechatQrSrc}
                      alt={`公众号 ${siteConfig.wechatName} 二维码`}
                      width={184}
                      height={184}
                      className="h-44 w-44 rounded-lg border border-border bg-white object-contain p-1.5"
                    />
                    <a
                      href={siteConfig.wechatQrSrc}
                      download={`IkunD-${siteConfig.wechatName}-QR.png`}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline sm:hidden"
                    >
                      <Download className="w-3.5 h-3.5" />
                      长按上方图片识别或点击保存二维码
                    </a>
                  </>
                ) : (
                  <div className="flex h-44 w-44 flex-col items-center justify-center rounded-lg border border-dashed border-foreground/20 bg-background px-4 text-center">
                    <QrCode className="w-9 h-9 text-foreground/30 mb-2.5" />
                    <p className="text-xs font-semibold text-foreground/75">
                      公众号二维码待配置
                    </p>
                    <p className="mt-1 text-[11px] leading-[1.6] text-foreground/50">
                      上线前请放置真实二维码，当前可在微信搜索「
                      {siteConfig.wechatName}」关注
                    </p>
                  </div>
                )}

                <p className="mt-4 text-[13.5px] font-medium text-foreground">
                  微信扫码关注公众号【{siteConfig.wechatName}】，回复「
                  <span className="text-accent font-semibold">
                    {siteConfig.communityKeyword}
                  </span>
                  」查看教程。
                </p>
              </div>

              <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyKeyword}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" />
                      已复制「{siteConfig.communityKeyword}」
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      复制回复词：{siteConfig.communityKeyword}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  className="inline-flex items-center justify-center rounded-full border border-border px-5 py-2.5 text-[14px] font-medium text-foreground/80 hover:bg-muted transition-colors cursor-pointer"
                >
                  稍后再看
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </CommunityModalContext.Provider>
  );
}

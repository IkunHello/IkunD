"use client";

import { Download } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

const ease = [0.16, 1, 0.3, 1] as const;

export function Header(): ReactNode {
  const [showDownloadCta, setShowDownloadCta] = useState(false);

  useEffect(() => {
    const target = document.getElementById("hero-download-btn");
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowDownloadCta(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        className="fixed top-0 left-0 w-full h-25 z-1001 pointer-events-none"
        style={{
          backdropFilter: "blur(15px)",
          WebkitBackdropFilter: "blur(15px)",
          maskImage: "linear-gradient(black 0%, black 40%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(black 0%, black 40%, transparent 100%)",
        }}
        aria-hidden="true"
      />

      <header className="fixed top-0 left-0 right-0 z-1003 mix-blend-exclusion">
        <div className="mx-auto flex h-16 lg:h-20 w-full items-center justify-between px-5 sm:px-8">
          <motion.a
            href="#top"
            className="flex items-center gap-2.5"
            aria-label="IkunD 首页"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease }}
          >
            <img
              src="./brand/ikund-mark-mono-white.svg"
              alt=""
              width={24}
              height={24}
              className="w-6 h-6"
            />
            <span className="text-[17px] font-bold tracking-[-0.02em] text-white">
              IkunD
            </span>
          </motion.a>

          <motion.span
            aria-hidden="true"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease }}
            className="hidden sm:block absolute left-1/2 -translate-x-1/2 text-[13px] font-light tracking-[0.35em] text-white/65 pointer-events-none select-none"
          >
            只 因 你 太 美
          </motion.span>

          <div className="flex items-center justify-end min-w-[104px]">
            <AnimatePresence>
              {showDownloadCta && (
                <motion.a
                  key="header-download-cta"
                  href="#top"
                  initial={{ opacity: 0, scale: 0.86, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.86, y: -6 }}
                  transition={{ duration: 0.32, ease }}
                  className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 sm:py-2.5 text-[13px] sm:text-[13.5px] font-semibold tracking-[0.02em] text-black bg-white rounded-full hover:bg-white/90 active:scale-[0.97] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  免费下载
                </motion.a>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>
    </>
  );
}

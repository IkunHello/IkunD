"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

const navLinks = [
  { label: "产品功能", href: "#design" },
  { label: "AI 设计", href: "#ai-mcp" },
  { label: "数据存储", href: "#storage" },
] as const;

const ease = [0.23, 1, 0.32, 1] as const;

function HamburgerIcon({
  isOpen,
  color = "white",
}: {
  isOpen: boolean;
  color?: string;
}): ReactNode {
  return (
    <div className="w-6 h-4 relative flex flex-col justify-between cursor-pointer">
      <motion.span
        className="block h-0.5 w-full origin-center rounded-full"
        style={{ backgroundColor: color }}
        animate={isOpen ? { rotate: 45, y: 7 } : { rotate: 0, y: 0 }}
        transition={{ duration: 0.25, ease }}
      />
      <motion.span
        className="block h-0.5 w-full origin-center rounded-full"
        style={{ backgroundColor: color }}
        animate={isOpen ? { opacity: 0 } : { opacity: 1 }}
        transition={{ duration: 0.15 }}
      />
      <motion.span
        className="block h-0.5 w-full origin-center rounded-full"
        style={{ backgroundColor: color }}
        animate={isOpen ? { rotate: -45, y: -7 } : { rotate: 0, y: 0 }}
        transition={{ duration: 0.25, ease }}
      />
    </div>
  );
}

export function Header(): ReactNode {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const closeMobileMenu = () => setMobileMenuOpen(false);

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

      <header className="hidden lg:block fixed top-0 left-0 right-0 z-1003 mix-blend-exclusion">
        <div className="mx-auto flex h-20 w-full items-center justify-between px-6 sm:px-8">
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

          <motion.nav
            className="flex items-center gap-1 absolute left-1/2 -translate-x-1/2"
            aria-label="主导航"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease }}
          >
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="px-4 py-2 text-[13.5px] font-normal tracking-[0.02em] text-white/80 hover:text-white transition-colors"
              >
                {link.label}
              </a>
            ))}
          </motion.nav>

          <motion.div
            className="flex items-center gap-3"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3, ease }}
          >
            <a
              href="#download"
              className="px-5 py-2.5 text-[13.5px] font-semibold tracking-[0.02em] text-black bg-white rounded-full hover:bg-white/90 transition-colors"
            >
              免费下载
            </a>
          </motion.div>
        </div>
      </header>

      <header className="lg:hidden fixed top-0 left-0 right-0 z-1003 mix-blend-exclusion">
        <div className="mx-auto flex h-16 w-full items-center justify-between px-5 sm:px-8">
          <motion.a
            href="#top"
            className="flex items-center gap-2"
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
            <span className="text-lg font-semibold text-white">IkunD</span>
          </motion.a>
          <motion.button
            type="button"
            className="p-2 -mr-2"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "关闭菜单" : "打开菜单"}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease }}
          >
            <HamburgerIcon isOpen={false} color="white" />
          </motion.button>
        </div>
      </header>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="lg:hidden fixed top-0 left-0 right-0 z-1004 bg-background border-b border-border shadow-lg"
          >
            <div className="flex h-16 w-full items-center justify-between px-5 sm:px-8">
              <a
                href="#top"
                className="flex items-center gap-2"
                aria-label="IkunD 首页"
                onClick={closeMobileMenu}
              >
                <img
                  src="./brand/ikund-mark-light.svg"
                  alt=""
                  width={24}
                  height={24}
                  className="w-6 h-6"
                />
                <span className="text-lg font-semibold text-foreground">
                  IkunD
                </span>
              </a>
              <button
                type="button"
                className="p-2 -mr-2"
                onClick={closeMobileMenu}
                aria-label="关闭菜单"
              >
                <HamburgerIcon isOpen={true} color="currentColor" />
              </button>
            </div>

            <nav
              className="px-6 py-4 overflow-y-auto max-h-[calc(100vh-4rem)]"
              aria-label="移动端导航"
            >
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  className="block py-4 text-base font-medium text-foreground border-b border-border"
                  onClick={closeMobileMenu}
                >
                  {link.label}
                </a>
              ))}

              <div className="flex flex-col gap-3 pt-6 pb-2">
                <a
                  href="#download"
                  className="w-full py-3 text-center text-sm font-semibold tracking-tight text-white bg-[#2563EB] rounded-full hover:bg-[#1D4ED8] transition-colors"
                  onClick={closeMobileMenu}
                >
                  免费下载
                </a>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

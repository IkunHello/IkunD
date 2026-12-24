"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { siteConfig } from "@/lib/metadata";

type NavItem = {
  label: string;
  href?: string;
  hasDropdown?: boolean;
  items?: { label: string; description: string; href: string }[];
  promo?: { title: string; description: string; href: string };
};

const navLinks: NavItem[] = [
  {
    label: "核心特性",
    hasDropdown: true,
    items: [
      {
        label: "独立工作区 Vault",
        description: "零弹窗实时本地保存，软件更新永不丢稿",
        href: "#features",
      },
      {
        label: "自有阿里云 OSS 同步",
        description: "多电脑自动双向合并，冲突自动保留副本",
        href: "#workspace",
      },
      {
        label: "设计 · 白板 · 幻灯片",
        description: "原生 .fig 编辑、矢量排版、组件变量与演示",
        href: "#features",
      },
    ],
    promo: {
      title: "免费 OSS 配置教程",
      description: `关注公众号回复【${siteConfig.wechatKeyword}】获取完整配置指南。`,
      href: "#workspace",
    },
  },
  {
    label: "下载客户端",
    href: "#download",
  },
  {
    label: "隐私与安全",
    href: "#privacy",
  },
  {
    label: "常见问题",
    href: "#faq",
  },
];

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

function DesktopDropdown({
  label,
  items,
  promo,
  isOpen,
  onOpen,
  onClose,
}: {
  label: string;
  items: { label: string; description: string; href: string }[];
  promo: { title: string; description: string; href: string } | undefined;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}): ReactNode {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setPosition({
        top: rect.bottom,
        left: rect.left + rect.width / 2,
      });
    } else if (!isOpen) {
      setPosition(null);
    }
  }, [isOpen]);

  return (
    <div className="relative" onMouseEnter={onOpen} onMouseLeave={onClose}>
      <button
        ref={buttonRef}
        className="flex items-center gap-1 px-4 py-2 text-[13.5px] font-normal tracking-[0.02em] text-white/75 hover:text-white transition-colors"
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        {label}
        <motion.div
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.2, ease }}
        >
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        </motion.div>
      </button>
      {typeof window !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isOpen && position && (
              <div
                className="fixed pt-2 z-2000"
                style={{
                  top: position.top,
                  left: position.left,
                  transform: "translateX(-50%)",
                }}
                onMouseEnter={onOpen}
                onMouseLeave={onClose}
              >
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.2, ease }}
                  className="flex items-stretch bg-background border border-border rounded-2xl shadow-lg overflow-hidden p-2 gap-2"
                >
                  <div className="min-w-60">
                    {items.map((item) => (
                      <a
                        key={item.label}
                        href={item.href}
                        onClick={onClose}
                        className="block px-4 py-3.5 rounded-xl hover:bg-muted transition-colors"
                      >
                        <div className="text-[14px] font-semibold tracking-[0.01em] text-foreground">
                          {item.label}
                        </div>
                        <div className="text-xs font-normal text-foreground/55 mt-1 leading-[1.65] tracking-[0.01em]">
                          {item.description}
                        </div>
                      </a>
                    ))}
                  </div>
                  {promo && (
                    <a
                      href={promo.href}
                      onClick={onClose}
                      className="group flex flex-col w-56 bg-muted text-foreground rounded-xl overflow-hidden"
                    >
                      <div className="relative flex-1 flex items-center justify-center overflow-hidden min-h-24">
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="w-36 h-36 rounded-full border border-accent/15" />
                          <div className="absolute w-24 h-24 rounded-full border border-accent/25" />
                          <div className="absolute w-14 h-14 rounded-full border border-accent/35" />
                        </div>
                      </div>
                      <div className="flex flex-col p-4 pt-2">
                        <h3 className="text-[14px] font-semibold tracking-[0.01em]">{promo.title}</h3>
                        <p className="text-xs font-normal text-foreground/60 mt-1.5 leading-[1.7] tracking-[0.01em]">
                          {promo.description}
                        </p>
                        <div className="flex justify-start mt-3">
                          <div className="w-8 h-8 rounded-full border border-foreground/20 flex items-center justify-center group-hover:bg-background/10 transition-colors">
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </div>
                        </div>
                      </div>
                    </a>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}

function MobileExpandable({
  label,
  items,
  isExpanded,
  onToggle,
  onClose,
}: {
  label: string;
  items: { label: string; description: string; href: string }[];
  isExpanded: boolean;
  onToggle: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <div className="border-b border-foreground/10">
      <button
        className="flex items-center justify-between py-4 w-full text-base font-medium text-foreground"
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        {label}
        <motion.div
          animate={{ rotate: isExpanded ? 180 : 0 }}
          transition={{ duration: 0.2 }}
        >
          <ChevronDown
            className="w-5 h-5 text-muted-foreground"
            aria-hidden="true"
          />
        </motion.div>
      </button>
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="pb-2 space-y-1">
              {items.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  className="block py-2 text-sm text-foreground/80 hover:text-foreground"
                  onClick={onClose}
                >
                  {item.label}
                </a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Header(): ReactNode {
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
    setMobileExpanded(null);
  };

  const handleMenuOpen = (label: string) => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setActiveMenu(label);
  };

  const handleMenuClose = () => {
    closeTimeoutRef.current = setTimeout(() => {
      setActiveMenu(null);
    }, 100);
  };

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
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
            {navLinks.map((link) =>
              link.hasDropdown && link.items ? (
                <DesktopDropdown
                  key={link.label}
                  label={link.label}
                  items={link.items}
                  promo={link.promo}
                  isOpen={activeMenu === link.label}
                  onOpen={() => handleMenuOpen(link.label)}
                  onClose={handleMenuClose}
                />
              ) : (
                <a
                  key={link.label}
                  href={link.href}
                  className="px-4 py-2 text-[13.5px] font-normal tracking-[0.02em] text-white/75 hover:text-white transition-colors"
                >
                  {link.label}
                </a>
              )
            )}
          </motion.nav>

          <motion.div
            className="flex items-center gap-3"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3, ease }}
          >
            <a
              href={siteConfig.releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 text-[13.5px] font-normal tracking-[0.02em] text-white/85 border border-white/45 rounded-full hover:text-white hover:border-white/70 hover:bg-white/10 transition-colors"
            >
              历史版本
            </a>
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
        <div className="mx-auto flex h-16 w-full items-center justify-between px-6 sm:px-8">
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
            className="lg:hidden fixed top-0 left-0 right-0 z-1004 bg-background border-b border-border"
          >
            <div className="flex h-16 w-full items-center justify-between px-6 sm:px-8">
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
                className="p-2 -mr-2"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="关闭菜单"
              >
                <HamburgerIcon isOpen={true} color="currentColor" />
              </button>
            </div>

            <nav
              className="px-6 py-4 overflow-y-auto max-h-[calc(100vh-4rem)]"
              aria-label="移动端导航"
            >
              {navLinks.map((link) =>
                link.hasDropdown && link.items ? (
                  <MobileExpandable
                    key={link.label}
                    label={link.label}
                    items={link.items}
                    isExpanded={mobileExpanded === link.label}
                    onToggle={() =>
                      setMobileExpanded(
                        mobileExpanded === link.label ? null : link.label
                      )
                    }
                    onClose={closeMobileMenu}
                  />
                ) : (
                  <a
                    key={link.label}
                    href={link.href}
                    className="block py-4 text-base font-medium text-foreground border-b border-border"
                    onClick={closeMobileMenu}
                  >
                    {link.label}
                  </a>
                )
              )}

              <div className="flex flex-col gap-3 pt-6">
                <a
                  href="#download"
                  className="w-full py-3 text-center text-sm font-medium tracking-tight text-background bg-foreground rounded-full hover:bg-foreground/90 transition-colors"
                  onClick={closeMobileMenu}
                >
                  免费下载客户端
                </a>
                <a
                  href={siteConfig.releasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 text-center text-sm font-medium tracking-tight text-foreground border border-border rounded-full hover:bg-muted transition-colors"
                  onClick={closeMobileMenu}
                >
                  查看历史版本
                </a>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

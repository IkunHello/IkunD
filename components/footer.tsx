"use client";

import { type ReactNode } from "react";
import { siteConfig } from "@/lib/metadata";

const footerLinks = {
  product: {
    title: "产品",
    links: [
      { label: "核心特性", href: "#features" },
      { label: "托管 Vault & OSS", href: "#workspace" },
      { label: "下载客户端", href: "#download" },
      { label: "常见问题", href: "#faq" },
    ],
  },
  security: {
    title: "架构与安全",
    links: [
      { label: "隐私与网络承诺", href: "#privacy" },
      { label: "首次安装说明", href: "#download" },
      {
        label: "SHA256 校验文件",
        href: "https://github.com/IkunHello/IkunD-Releases/releases/latest/download/SHA256SUMS.txt",
        external: true,
      },
    ],
  },
  releases: {
    title: "分发与支持",
    links: [
      {
        label: "全部历史版本",
        href: siteConfig.releasesUrl,
        external: true,
      },
      {
        label: "问题反馈 (Issues)",
        href: siteConfig.issuesUrl,
        external: true,
      },
      { label: "MIT 开源许可", href: "./LICENSE" },
    ],
  },
};

export function Footer(): ReactNode {
  return (
    <footer className="relative w-full bg-background text-foreground overflow-hidden">
      <div className="absolute inset-0 flex items-center justify-center px-6 sm:px-8 pointer-events-none">
        <div className="relative w-full max-w-270 h-full">
          <div className="absolute left-0 top-0 bottom-0 w-px bg-foreground/10" />
          <div className="absolute right-0 top-0 bottom-0 w-px bg-foreground/10" />
          <div className="absolute left-0 top-full w-px bg-foreground/10 h-screen" />
          <div className="absolute right-0 top-full w-px bg-foreground/10 h-screen" />
        </div>
      </div>

      <div className="relative flex items-center justify-center px-6 sm:px-8 pt-16">
        <div className="relative w-full max-w-270">
          <div className="absolute bottom-0 left-0 right-0 h-px bg-foreground/10" />
          <div className="absolute bottom-0 right-full h-px bg-foreground/10 w-screen" />
          <div className="absolute bottom-0 left-full h-px bg-foreground/10 w-screen" />
          <div className="absolute -left-0.75 -bottom-0.75 w-1.5 h-1.5 bg-foreground" />
          <div className="absolute -right-0.75 -bottom-0.75 w-1.5 h-1.5 bg-foreground" />
          <div className="relative w-full px-8 sm:px-12 py-12">
            <div className="flex flex-col lg:flex-row justify-between gap-12 lg:gap-8">
              <div className="lg:max-w-xs">
                <a href="#" className="flex items-center gap-2.5">
                  <img
                    src="./brand/ikund-mark-light.svg"
                    alt="IkunD"
                    width={24}
                    height={24}
                    className="w-6 h-6"
                  />
                  <span className="text-[17px] font-bold tracking-[-0.02em] text-foreground">
                    IkunD
                  </span>
                </a>
                <p className="mt-4 text-[13.5px] font-light text-foreground/50 max-w-xs leading-[1.8] tracking-[0.015em]">
                  本地优先桌面设计工具。基于开源项目 OpenPencil（MIT License）构建。
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 lg:gap-16">
                {Object.values(footerLinks).map((section) => (
                  <div key={section.title}>
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/40 mb-5">
                      {section.title}
                    </h3>
                    <ul className="space-y-3">
                      {section.links.map((link) => (
                        <li key={link.label}>
                          <a
                            href={link.href}
                            target={
                              "external" in link && link.external
                                ? "_blank"
                                : undefined
                            }
                            rel={
                              "external" in link && link.external
                                ? "noopener noreferrer"
                                : undefined
                            }
                            className="text-[13.5px] font-normal tracking-[0.015em] text-foreground/65 hover:text-foreground transition-colors"
                          >
                            {link.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="relative flex items-center justify-center px-6 sm:px-8 pb-12">
        <div className="relative w-full max-w-270">
          <div className="pt-8 px-8 sm:px-12">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <p className="text-xs font-normal tracking-[0.02em] text-foreground/45">
                © 2026 IkunD Desktop · 零官方账号体系 · 零官方云端代管
              </p>
              <div className="flex flex-wrap gap-6">
                <a
                  href="#privacy"
                  className="text-xs font-normal tracking-[0.02em] text-foreground/50 hover:text-foreground transition-colors"
                >
                  隐私承诺
                </a>
                <a
                  href="./LICENSE"
                  className="text-xs font-normal tracking-[0.02em] text-foreground/50 hover:text-foreground transition-colors"
                >
                  OpenPencil MIT License
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

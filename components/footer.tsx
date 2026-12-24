"use client";

import type { ReactNode } from "react";

export function Footer(): ReactNode {
  return (
    <footer className="relative w-full bg-background text-foreground overflow-hidden">
      <div className="relative flex items-center justify-center px-6 sm:px-8 py-8">
        <div className="relative w-full max-w-270">
          <div className="px-4 sm:px-8">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <p className="text-xs font-normal tracking-[0.02em] text-foreground/45">
                © 2026 IkunD · 免费桌面设计工具
              </p>
              <a
                href="https://beian.miit.gov.cn/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-normal tracking-[0.02em] text-foreground/45 hover:text-foreground transition-colors"
              >
                苏ICP备2026106462号
              </a>
              <div className="flex flex-wrap gap-6">
                <a
                  href="#storage"
                  className="text-xs font-normal tracking-[0.02em] text-foreground/50 hover:text-foreground transition-colors"
                >
                  隐私说明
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

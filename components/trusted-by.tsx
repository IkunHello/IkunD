"use client";

import { type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { LogoLoop, type LogoItem } from "@/components/logo-loop";

const ease = [0.16, 1, 0.3, 1] as const;

const capabilities = [
  "Figma .fig 原生读写",
  "CanvasKit Skia 渲染引擎",
  "Taffy Flexbox & Grid 布局",
  "独立目录 Vault 实时保存",
  "私有阿里云 OSS 自动同步",
  "设计 · 白板 · 幻灯片三合一",
  "设计变量与智能检查",
  "JSX / SVG / PNG / PPTX 导出",
  "100% 离线可用免注册",
  "minisign 签名安全更新",
];

const items: LogoItem[] = capabilities.map((label) => ({
  node: (
    <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-border bg-muted/60 text-xs sm:text-sm font-medium text-foreground/80 whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-accent" />
      {label}
    </span>
  ),
}));

export function TrustedBy(): ReactNode {
  return (
    <section className="relative w-full bg-background py-14 sm:py-18">
      <div className="flex flex-col items-center">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease }}
          className="flex items-center gap-1.5 text-accent mb-3"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span className="text-xs font-medium tracking-wider uppercase">
            Built for Local Sovereignty
          </span>
        </motion.div>
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.1, ease }}
          className="text-base sm:text-lg font-serif text-foreground/80 mb-8 text-center px-6"
        >
          基于 Rust + Tauri v2 + CanvasKit WASM 打造，把专业设计体验交还给你自己
        </motion.p>
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.2, ease }}
          className="w-full"
        >
          <LogoLoop logos={items} speed={42} logoHeight={34} gap={24} />
        </motion.div>
      </div>
    </section>
  );
}

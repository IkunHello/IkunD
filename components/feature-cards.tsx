"use client";

import { type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

type FeatureCardItem = {
  title: string;
  description: string;
  href: string;
  visual: "comparison" | "chart" | "code";
};

const features: FeatureCardItem[] = [
  {
    title: "本地优先，拒绝云端绑架",
    description:
      "无需注册登录、无席位订阅、无强制上传。断网环境下照常流畅编辑与导出，你的每一次创意都牢牢留在自己硬盘里。",
    href: "#download",
    visual: "comparison",
  },
  {
    title: "独立工作区，升级永不丢稿",
    description:
      "新建与修改自动原子落盘到应用独立数据目录（Vault），彻底隔离于软件安装目录与浏览器缓存，软件升级或强退也不丢进度。",
    href: "#workspace",
    visual: "chart",
  },
  {
    title: "连接私有阿里云 OSS 双向同步",
    description:
      "需要多台电脑无缝衔接时，接入你自己掌控的私有 OSS。历史版本采用不可变写入（forbid-overwrite），冲突自动保留副本，绝不静默覆盖。",
    href: "#workspace",
    visual: "code",
  },
];

function ComparisonVisual(): ReactNode {
  const rows = [
    { name: "IkunD", mode: "打开即用", cost: "¥0 / 永久", highlight: true },
    { name: "在线 SaaS", mode: "强依赖云端", cost: "按席位订阅", highlight: false },
    { name: "传统单机", mode: "手动另存为", cost: "换机靠 U 盘", highlight: false },
  ];

  return (
    <div className="w-full h-full flex items-end justify-center p-6">
      <div className="w-full max-w-xs">
        <div className="grid grid-cols-3 text-[11px] font-medium tracking-[0.04em] text-foreground/45 pb-2.5 border-b border-border">
          <div>工具形态</div>
          <div className="text-center">工作流</div>
          <div className="text-center">云端成本</div>
        </div>
        {rows.map((row, i) => (
          <motion.div
            key={row.name}
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: i * 0.1, ease }}
            className={`grid grid-cols-3 py-3 text-xs sm:text-[13px] tracking-[0.01em] ${i < rows.length - 1 ? "border-b border-border" : ""} ${row.highlight ? "" : "text-foreground/50 font-normal"}`}
          >
            <div className={row.highlight ? "flex items-center gap-2" : ""}>
              {row.highlight && <div className="w-2.5 h-2.5 rounded-full bg-accent" />}
              <span className={row.highlight ? "text-foreground font-bold" : ""}>
                {row.name}
              </span>
            </div>
            <div className={`text-center ${row.highlight ? "text-accent font-semibold" : ""}`}>
              {row.mode}
            </div>
            <div className={`text-center tabular-nums ${row.highlight ? "text-accent font-semibold" : ""}`}>
              {row.cost}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function ChartVisual(): ReactNode {
  return (
    <div className="w-full h-full flex items-center justify-center p-8 sm:p-6">
      <div className="relative w-full max-w-xs">
        <div className="mb-3">
          <div className="text-[11px] font-medium tracking-[0.04em] text-foreground/45">数据安全归属率</div>
          <div className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-accent tabular-nums mt-0.5">100% 本地可控</div>
        </div>
        <div className="flex items-end justify-between gap-2 h-24 sm:h-32">
          {[0.38, 0.48, 0.56, 0.62, 0.72, 0.78, 0.84, 0.9, 0.95, 1].map(
            (height, i) => (
              <motion.div
                key={i}
                className="flex-1 bg-linear-to-t from-accent/85 to-accent/35 rounded-t origin-bottom"
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.05, ease }}
                style={{ height: `${height * 100}%` }}
              />
            )
          )}
        </div>
        <div className="flex items-center justify-between mt-3">
          <span className="text-[11px] font-normal tracking-[0.02em] text-foreground/50">原子写入 + SHA-256 校验</span>
          <span className="text-[11px] font-semibold tracking-[0.02em] text-accent">零静默覆盖</span>
        </div>
      </div>
    </div>
  );
}

function CodeVisual(): ReactNode {
  const codeLines = [
    { text: "IkunD/v2/docs/<docId>/", style: "text-muted-foreground" },
    { text: "  ├── meta.json        # 轻索引", style: "text-accent" },
    { text: "  ├── cover.png        # 封面预览", style: "text-accent" },
    { text: "  └── versions/", style: "text-foreground" },
    { text: "       ├── v1-sha256.fig", style: "text-accent" },
    { text: "       └── v2-sha256.fig", style: "text-accent" },
    { text: "x-oss-forbid-overwrite: true", style: "text-muted-foreground" },
  ];

  return (
    <div className="w-full h-full flex items-center justify-start p-6 overflow-hidden">
      <pre className="text-xs font-sans tabular-nums leading-[1.75] tracking-[0.01em]">
        <code>
          {codeLines.map((line, i) => (
            <motion.span
              key={i}
              className={`block ${line.style}`}
              initial={{ opacity: 0, x: -8 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.3, delay: i * 0.05, ease }}
            >
              {line.text}
            </motion.span>
          ))}
        </code>
      </pre>
    </div>
  );
}

function FeatureCard({ card, index }: { card: FeatureCardItem; index: number }): ReactNode {
  return (
    <motion.a
      href={card.href}
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      viewport={{ once: true, margin: "-100px" }}
      transition={{ duration: 0.6, delay: index * 0.1, ease }}
      className="group flex flex-col bg-muted/50 border border-border rounded-sm overflow-hidden hover:border-accent/40 hover:shadow-lg transition-[border-color,box-shadow]"
    >
      <div className="relative h-56 sm:h-64 bg-background">
        {card.visual === "comparison" && <ComparisonVisual />}
        {card.visual === "chart" && <ChartVisual />}
        {card.visual === "code" && <CodeVisual />}
      </div>
      <div className="flex flex-col p-6 sm:p-7">
        <h3 className="text-[18px] font-semibold leading-[1.4] tracking-[-0.01em] text-foreground">{card.title}</h3>
        <p className="mt-2.5 text-[14px] font-normal text-foreground/60 leading-[1.85] tracking-[0.01em]">
          {card.description}
        </p>
        <div className="flex items-center gap-1.5 mt-5 text-[13px] font-medium tracking-[0.02em] text-foreground/75 group-hover:text-accent transition-colors">
          了解更多
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </div>
      </div>
    </motion.a>
  );
}

export function FeatureCards(): ReactNode {
  return (
    <section id="features" className="relative w-full bg-background py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="flex flex-col items-center text-center mb-16">
          <motion.span
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, ease }}
            className="text-xs font-semibold tracking-[0.16em] text-accent/85 mb-3.5"
          >
            核心架构
          </motion.span>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1, ease }}
            className="text-3xl sm:text-4xl md:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-foreground"
          >
            <span className="font-light text-foreground/80">为本地可控而设计的</span>
            <br />
            <span className="font-bold text-accent">下一代桌面工作流</span>
          </motion.h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {features.map((card, index) => (
            <FeatureCard key={card.title} card={card} index={index} />
          ))}
        </div>
      </div>
    </section>
  );
}

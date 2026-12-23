"use client";

import { type ReactNode } from "react";
import {
  ArrowRight,
  HardDrive,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

type PrincipleCard = {
  icon: ReactNode;
  label: string;
  sub: string;
};

const principles: PrincipleCard[] = [
  {
    icon: <HardDrive className="w-10 h-10" strokeWidth={1.2} />,
    label: "独立目录原子落盘",
    sub: "临时文件写入 + SHA-256 校验",
  },
  {
    icon: <Lock className="w-10 h-10" strokeWidth={1.2} />,
    label: "系统密钥串隔离",
    sub: "OSS 凭证不落明文、不进日志",
  },
  {
    icon: <Radio className="w-10 h-10" strokeWidth={1.2} />,
    label: "零统计零静默外呼",
    sub: "关闭更新后完全静默零联网",
  },
  {
    icon: <ShieldCheck className="w-10 h-10" strokeWidth={1.2} />,
    label: "minisign 签名更新",
    sub: "先确认落盘再退出升级",
  },
];

export function Principles(): ReactNode {
  return (
    <section
      id="privacy"
      className="relative w-full bg-muted text-foreground py-24 sm:py-32"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div className="flex flex-col">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, ease }}
              className="flex items-center gap-2 mb-6 text-accent"
            >
              <Sparkles className="w-4 h-4" />
              <span className="text-sm font-medium">隐私与网络安全承诺</span>
            </motion.div>

            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.1, ease }}
              className="text-3xl sm:text-4xl lg:text-5xl font-medium font-serif leading-tight"
            >
              设计资产主权，
              <br />
              <span className="text-accent">从第一行代码开始</span>
            </motion.h2>

            <motion.blockquote
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.2, ease }}
              className="mt-6 pl-4 border-l-2 border-accent text-foreground/80 leading-relaxed max-w-lg text-sm sm:text-base"
            >
              使用 IkunD 无需注册。设计稿默认保存在本机独立工作区，只有你主动连接并授权后，才会同步到你自己的阿里云 OSS。IkunD 不代管任何设计稿与 OSS 密钥，不嵌入第三方统计像素，自动检查更新可随时关闭。
            </motion.blockquote>

            <motion.a
              href="#download"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.3, ease }}
              className="group inline-flex items-center gap-2 mt-8 px-6 py-3 bg-foreground text-background rounded-full text-sm font-medium w-fit hover:bg-foreground/90 transition-colors"
            >
              立即下载体验
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </motion.a>
          </div>

          <div className="grid grid-cols-2 gap-3 max-w-md lg:ml-auto w-full">
            {principles.map((principle, index) => (
              <motion.div
                key={principle.label}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.1 * index, ease }}
                className="aspect-square flex flex-col items-center justify-center bg-background/70 border border-border rounded-sm p-4 text-center"
              >
                <div className="mb-3 text-accent">{principle.icon}</div>
                <p className="text-sm font-medium text-foreground">
                  {principle.label}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {principle.sub}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Cloud,
  HardDrive,
  Laptop,
  WifiOff,
} from "lucide-react";
import { motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

export function SectionStorage(): ReactNode {
  const [localDocTitle, setLocalDocTitle] = useState("轻物商城改版.fig");
  const [localStatus, setLocalStatus] = useState("已保存到本机");

  const handleEditLocal = (value: string) => {
    setLocalDocTitle(value);
    setLocalStatus("保存中...");
    setTimeout(() => {
      setLocalStatus("已保存到本机");
    }, 280);
  };

  return (
    <section
      id="storage"
      className="relative w-full bg-background py-24 sm:py-32"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="flex flex-col items-center text-center max-w-2xl mx-auto">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.08, ease }}
            className="text-3xl sm:text-4xl lg:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-foreground"
          >
            <span className="font-light text-foreground/80">简单配置OSS</span>
            <br />
            <span className="font-bold text-accent">一键数据私有化云部署</span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.14, ease }}
            className="mt-5 text-[15px] sm:text-[16px] font-light text-foreground/65 leading-[1.85] tracking-[0.015em]"
          >
            设计稿自动保存在自己的云端，多台设备实时同步，设计稿高度安全可控。配置过程可见公众号【AiBuilding】回复IkunD，如需要帮忙部署服务可以私信。
          </motion.p>
        </div>

        {/* Two Large Side-by-Side Cards — Original FeatureCards Architectural Style */}
        <div className="mt-14 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Local Storage */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, ease }}
            className="flex flex-col justify-between rounded-sm border border-border bg-muted/50 p-7 sm:p-8 hover:border-accent/40 hover:shadow-lg transition-[border-color,box-shadow]"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium tracking-[0.02em] text-foreground/75">
                <WifiOff className="w-3.5 h-3.5 text-accent" />
                无需联网 · 无需注册
              </div>
              <h3 className="mt-5 text-[20px] sm:text-[22px] font-semibold tracking-[-0.01em] text-foreground">
                本地保存｜断网也能继续画
              </h3>
              <p className="mt-3 text-[14.5px] font-normal leading-[1.85] tracking-[0.01em] text-foreground/60">
                打开本地文件，修改后自动保存。无需注册，也不必先把设计稿上传到云端。
              </p>
            </div>

            <div className="mt-7 rounded-md border border-border bg-background p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs mb-3">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/70">
                  <HardDrive className="w-3.5 h-3.5 text-[#2563EB]" />
                  本机工作区
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <Check className="w-3 h-3" />
                  {localStatus}
                </span>
              </div>
              <label
                htmlFor="local-doc-input"
                className="block text-[11px] text-foreground/50 mb-1.5"
              >
                试着修改文件名，体验实时保存状态：
              </label>
              <input
                id="local-doc-input"
                type="text"
                value={localDocTitle}
                onChange={(e) => handleEditLocal(e.target.value)}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-xs font-medium text-foreground focus:border-[#2563EB] focus:outline-none"
              />
              <p className="mt-2.5 text-[11px] text-foreground/50">
                关闭窗口后重新打开，依然回到上次编辑进度。
              </p>
            </div>
          </motion.div>

          {/* Card 2: Own Cloud Sync */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, delay: 0.1, ease }}
            className="flex flex-col justify-between rounded-sm border border-border bg-muted/50 p-7 sm:p-8 hover:border-accent/40 hover:shadow-lg transition-[border-color,box-shadow]"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/8 px-3 py-1 text-xs font-medium tracking-[0.02em] text-accent">
                <Cloud className="w-3.5 h-3.5" />
                可选接入 · 个人掌控
              </div>
              <h3 className="mt-5 text-[20px] sm:text-[22px] font-semibold tracking-[-0.01em] text-foreground">
                自有云同步｜换台电脑，接着画
              </h3>
              <p className="mt-3 text-[14.5px] font-normal leading-[1.85] tracking-[0.01em] text-foreground/60">
                在两台电脑上连接同一个存储桶。确认同步完成后，到另一台电脑打开文件。两边同时修改时，保留冲突副本供你核对。
              </p>
            </div>

            <div className="mt-7 rounded-md border border-border bg-background p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2.5 text-center">
                <div className="rounded-lg border border-border bg-white p-3">
                  <Laptop className="w-5 h-5 text-foreground/75 mx-auto mb-1.5" />
                  <div className="text-xs font-semibold text-foreground">
                    电脑 A
                  </div>
                  <div className="text-[11px] text-foreground/50 mt-0.5">
                    编辑并同步上传
                  </div>
                </div>

                <ArrowRight className="w-4 h-4 text-[#2563EB] mx-auto rotate-90 sm:rotate-0" />

                <div className="rounded-lg border border-[#2563EB]/35 bg-[#EFF6FF] p-3">
                  <Cloud className="w-5 h-5 text-[#2563EB] mx-auto mb-1.5" />
                  <div className="text-xs font-semibold text-[#2563EB]">
                    自有阿里云 OSS
                  </div>
                  <div className="text-[11px] text-[#2563EB]/75 mt-0.5">
                    同一存储桶
                  </div>
                </div>

                <ArrowRight className="w-4 h-4 text-[#2563EB] mx-auto rotate-90 sm:rotate-0" />

                <div className="rounded-lg border border-border bg-white p-3">
                  <Laptop className="w-5 h-5 text-foreground/75 mx-auto mb-1.5" />
                  <div className="text-xs font-semibold text-foreground">
                    电脑 B
                  </div>
                  <div className="text-[11px] text-foreground/50 mt-0.5">
                    拉取最新继续画
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-foreground/55 text-center">
                单人多设备接续工作 · 两侧同时改动时自动保留冲突副本
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

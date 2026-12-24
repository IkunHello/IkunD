"use client";

import { useState, type ReactNode } from "react";
import {
  Check,
  Download,
  FileUp,
  FolderTree,
  MousePointerClick,
} from "lucide-react";
import { motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

const STEPS = [
  {
    id: 0,
    label: "1. 拖入 .fig 文件",
    short: "拖入文件",
    icon: <FileUp className="w-3.5 h-3.5" />,
    detail: "将本地「商城改版_副本.fig」拖入 IkunD 窗口，无需先上传云端。",
  },
  {
    id: 1,
    label: "2. 展开页面与图层",
    short: "展开图层",
    icon: <FolderTree className="w-3.5 h-3.5" />,
    detail: "保留原有页面分组、画板结构与命名，直接定位到需要修改的组件。",
  },
  {
    id: 2,
    label: "3. 改动一个按钮",
    short: "继续修改",
    icon: <MousePointerClick className="w-3.5 h-3.5" />,
    detail: "选中结算按钮调整文字、尺寸或主色，改动即时生效并自动保存。",
  },
  {
    id: 3,
    label: "4. 导出 .fig 副本",
    short: "导出副本",
    icon: <Download className="w-3.5 h-3.5" />,
    detail: "修改完成后导出一份新的 .fig 文件自己保管，方便归档或发给同事。",
  },
] as const;

export function SectionFigma(): ReactNode {
  const [step, setStep] = useState(0);

  return (
    <section id="figma" className="relative w-full bg-muted py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Title */}
          <div className="lg:col-span-5 flex flex-col">
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.08, ease }}
              className="text-3xl sm:text-4xl lg:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-foreground"
            >
              <span className="font-light text-foreground/80">无缝导入导出</span>
              <br />
              <span className="font-bold text-accent">其他主流设计工具</span>
            </motion.h2>
          </div>

          {/* Right Interactive 4-Step Migration Flow */}
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.65, delay: 0.12, ease }}
            className="lg:col-span-7"
          >
            <div className="rounded-md border border-border bg-background shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-neutral-900 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-white/25" />
                  <span className="font-normal tracking-[0.02em] text-white/65">
                    .fig 导入与导出流程演示
                  </span>
                </div>
                <span className="text-[11px] font-normal text-white/45">
                  点击步骤查看
                </span>
              </div>

              {/* Step Switcher */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-border bg-muted/40">
                {STEPS.map((item) => {
                  const active = step === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStep(item.id)}
                      className={`flex items-center justify-center gap-1.5 px-3 py-3 text-xs tracking-[0.015em] transition-colors cursor-pointer border-b-2 ${
                        active
                          ? "border-accent bg-background text-accent font-semibold"
                          : "border-transparent text-foreground/60 hover:text-foreground font-normal"
                      }`}
                    >
                      {item.icon}
                      <span>{item.short}</span>
                    </button>
                  );
                })}
              </div>

              {/* Visual Stage */}
              <div className="p-6 sm:p-7 min-h-[260px] flex flex-col justify-between bg-background">
                <motion.div
                  key={step}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="flex-1 flex items-center justify-center"
                >
                  {step === 0 && (
                    <div className="w-full max-w-md rounded-xl border-2 border-dashed border-[#2563EB]/50 bg-white p-6 text-center">
                      <FileUp className="w-8 h-8 text-[#2563EB] mx-auto mb-3" />
                      <p className="text-sm font-semibold text-foreground">
                        商城改版_副本.fig
                      </p>
                      <p className="mt-1 text-xs text-foreground/55">
                        拖入 IkunD 窗口即可解析本地 .fig 文件
                      </p>
                    </div>
                  )}

                  {step === 1 && (
                    <div className="w-full max-w-md rounded-xl border border-border bg-white p-4 text-left shadow-xs">
                      <div className="text-[11px] font-semibold text-foreground/45 mb-2.5">
                        已还原页面与图层
                      </div>
                      <div className="space-y-1.5 text-xs">
                        <div className="rounded bg-muted/60 px-2.5 py-1.5 font-medium text-foreground">
                          页面 1 · 商城首页
                        </div>
                        <div className="rounded bg-[#2563EB]/10 px-2.5 py-1.5 font-medium text-[#2563EB]">
                          页面 2 · 结算页（32 个图层）
                        </div>
                        <div className="pl-4 text-foreground/65">
                          ↳ Header / 商品清单 / PrimaryButton
                        </div>
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="w-full max-w-md rounded-xl border border-border bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between text-xs text-foreground/55 mb-4">
                        <span>选中图层：PrimaryButton</span>
                        <span className="text-[#2563EB] font-medium">
                          已修改填充色与圆角
                        </span>
                      </div>
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <div className="rounded-md bg-neutral-900 px-5 py-2.5 text-xs font-medium text-white/75 line-through">
                          提交订单
                        </div>
                        <span className="text-foreground/40 text-xs">→</span>
                        <div className="rounded-xl bg-[#2563EB] px-6 py-3 text-xs font-semibold text-white ring-2 ring-[#2563EB]/30">
                          立即结算
                        </div>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="w-full max-w-md rounded-xl border border-border bg-white p-5 text-left shadow-xs">
                      <div className="flex items-center gap-2 text-emerald-600 text-xs font-semibold mb-2">
                        <Check className="w-4 h-4" />
                        已导出副本到本机目录
                      </div>
                      <div className="rounded-lg bg-muted/70 px-3.5 py-2.5 text-xs font-medium text-foreground flex items-center justify-between">
                        <span>商城改版_v2.fig</span>
                        <span className="text-foreground/50">可独立保存</span>
                      </div>
                    </div>
                  )}
                </motion.div>

                <div className="mt-5 flex items-center justify-between gap-4 border-t border-border/70 pt-4 text-xs">
                  <p className="text-foreground/70">
                    {(STEPS[step] ?? STEPS[0]).detail}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep((s) => (s + 1) % STEPS.length)}
                    className="shrink-0 font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    下一步
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

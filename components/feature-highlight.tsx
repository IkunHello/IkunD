"use client";

import { useState, type ReactNode } from "react";
import { Check, Cloud, Copy, FolderLock, Layers } from "lucide-react";
import { motion } from "motion/react";
import { siteConfig } from "@/lib/metadata";

const ease = [0.16, 1, 0.3, 1] as const;

const highlights = [
  {
    icon: <FolderLock className="w-4 h-4" />,
    text: "新建与修改自动写入独立数据目录，关闭标签页无弹窗，重启软件直接回到上次进度。",
  },
  {
    icon: <Cloud className="w-4 h-4" />,
    text: "绑定自己的阿里云 OSS 后，10 秒防抖自动后台同步；双端同时修改自动保留「冲突副本」。",
  },
  {
    icon: <Layers className="w-4 h-4" />,
    text: "原生兼容 .fig 格式，同时支持随时导出 .fig、PNG、SVG、PPTX 与 Design JSX。",
  },
];

function WorkspacePreviewCard(): ReactNode {
  const docs = [
    {
      name: "移动端设计系统.fig",
      meta: "刚刚自动保存 · 4.2 MB",
      status: "已自动同步",
      accent: true,
    },
    {
      name: "IkunD 官网改版.fig",
      meta: "2 分钟前 · 1.8 MB",
      status: "已自动保存",
      accent: false,
    },
    {
      name: "产品评审白板",
      meta: "昨天 21:40 · 640 KB",
      status: "仅本机",
      accent: false,
    },
  ];

  return (
    <div className="relative bg-accent/5 rounded-md border border-accent/15 pt-10 px-6 sm:px-10 overflow-hidden h-full flex flex-col w-full">
      <div className="relative w-full max-w-md mx-auto flex-1 flex flex-col">
        <div className="relative bg-neutral-900 rounded-t-2xl pt-2.5 px-2.5 flex-1 flex flex-col shadow-2xl">
          <div className="flex items-center justify-between px-3 pb-2.5">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
            </div>
            <span className="text-[11px] font-normal tracking-[0.02em] text-white/55">
              IkunD · 工作区文件
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] text-blue-400 font-medium tracking-[0.02em]">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              OSS 已连接
            </span>
          </div>

          <div className="bg-background rounded-t-xl p-5 flex-1 border-t border-border">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs font-semibold tracking-[0.01em] text-foreground">工作区文件</p>
                <p className="text-[11px] font-normal text-foreground/45 mt-0.5 tracking-[0.01em]">
                  独立数据目录 · 软件更新不受影响
                </p>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-accent/10 text-accent">
                自动双向同步
              </span>
            </div>

            <div className="space-y-2.5">
              {docs.map((doc) => (
                <div
                  key={doc.name}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-muted/40"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold tracking-[0.005em] text-foreground truncate">
                      {doc.name}
                    </p>
                    <p className="text-[11px] font-normal text-foreground/45 mt-0.5 tabular-nums">
                      {doc.meta}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-medium border ${
                      doc.accent
                        ? "text-accent border-accent/30 bg-accent/10"
                        : "text-muted-foreground border-border bg-background"
                    }`}
                  >
                    {doc.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-12 bg-linear-to-t from-accent/10 to-transparent pointer-events-none" />
    </div>
  );
}

export function FeatureHighlight(): ReactNode {
  const [copied, setCopied] = useState(false);

  async function copyKeyword() {
    try {
      await navigator.clipboard.writeText(siteConfig.wechatKeyword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      id="workspace"
      className="relative w-full bg-background pb-24 sm:pb-32 overflow-hidden"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 lg:gap-20 items-stretch">
          <div className="flex flex-col justify-center">
            <motion.span
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, ease }}
              className="text-xs font-semibold tracking-[0.16em] text-accent/85 mb-4"
            >
              工作区与同步
            </motion.span>
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease }}
              className="text-3xl sm:text-4xl lg:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-foreground"
            >
              <span className="font-light text-foreground/80">类 Figma 丝滑体验，</span>
              <br />
              <span className="font-bold text-accent">完全掌控在本地</span>
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.1, ease }}
              className="mt-6 text-[15px] sm:text-[16px] font-light text-foreground/65 leading-[1.85] tracking-[0.015em] max-w-lg"
            >
              既拥有现代云端设计工具「零弹窗实时保存、多电脑随时接续」的顺手体验，又不需要把商业设计资产交给第三方托管。
            </motion.p>

            <motion.ul
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.2, ease }}
              className="mt-8 space-y-4"
            >
              {highlights.map((feature, index) => (
                <li key={index} className="flex items-start gap-3">
                  <span className="shrink-0 mt-1 text-accent">
                    {feature.icon}
                  </span>
                  <span className="text-[14px] sm:text-[15px] font-normal text-foreground/80 leading-[1.8] tracking-[0.01em]">
                    {feature.text}
                  </span>
                </li>
              ))}
            </motion.ul>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.3, ease }}
              className="mt-10 p-5 rounded-xl border border-border bg-muted/50 max-w-lg"
            >
              <p className="text-[12.5px] font-normal text-foreground/55 leading-[1.8] tracking-[0.01em]">
                没有阿里云 OSS？关注公众号，回复【
                <span className="font-semibold text-foreground">
                  {siteConfig.wechatKeyword}
                </span>
                】领取免费保姆级配置教程（仅本地使用无需购买任何云服务）。
              </p>
              <button
                type="button"
                onClick={copyKeyword}
                className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-foreground text-background text-xs font-semibold tracking-[0.02em] hover:bg-foreground/90 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    已复制关键词：{siteConfig.wechatKeyword}
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    复制关键词：{siteConfig.wechatKeyword}
                  </>
                )}
              </button>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2, ease }}
            className="flex justify-center lg:justify-end h-full"
          >
            <WorkspacePreviewCard />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

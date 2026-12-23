"use client";

import { useState, type ReactNode } from "react";
import { Plus, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { siteConfig } from "@/lib/metadata";

const ease = [0.16, 1, 0.3, 1] as const;

type FAQItem = {
  question: string;
  answer: string;
};

const faqs: FAQItem[] = [
  {
    question: "必须登录账号或配置云存储才能使用吗？",
    answer:
      "完全不需要。IkunD 是本地优先桌面软件，下载安装后直接进入个人工作台即可创建和编辑设计稿、白板与幻灯片，断网也能完整工作，没有任何强制登录或付费订阅。",
  },
  {
    question: "设计稿默认保存在哪里？软件更新后会丢失吗？",
    answer:
      "所有设计稿默认自动保存在应用独立的本地数据目录（托管 Vault）中，编辑时像在线工具一样无感实时保存。该目录与应用程序本体隔离，覆盖安装或版本升级不会清除你的任何设计稿。",
  },
  {
    question: "想在公司电脑和家里电脑之间同步，需要怎么配置？",
    answer:
      "在软件首页左侧点击「我的 OSS」，填入你自己的私有阿里云 OSS Bucket、已备案 HTTPS 自定义域名和专用低权限 RAM / STS 凭据即可。没有现成 OSS 时，关注公众号回复「IkunD免费云部署」即可领取免费配置教程。",
  },
  {
    question: "多台电脑同时改同一份设计稿会发生什么？",
    answer:
      "IkunD 的 OSS 同步基于不可变快照与版本哈希（v2 同步引擎）。当检测到远端已有更新版本时，会自动保留本地冲突副本并明确提示，绝不静默覆盖任何一方的修改。",
  },
  {
    question: "支持打开和导出哪些文件格式？",
    answer:
      "原生读写标准 .fig 文件，支持设计画布、自由白板与演示幻灯片三种工作模式，可一键导出 PNG、SVG、PDF 以及设计稿源码，同时支持导入 .pen / .sketch / .drawio 等常见格式。",
  },
  {
    question: "为什么 macOS 首次打开会提示无法验证开发者？",
    answer:
      "当前处于公开测试版（Preview）阶段，尚未接入 Apple Developer ID 公证，但 Tauri 自动更新已启用独立的 minisign 签名校验。首次打开在「系统设置 → 隐私与安全性」点击「仍要打开」即可正常使用。",
  },
];

function FAQAccordionItem({
  item,
  isOpen,
  onToggle,
  index,
}: {
  item: FAQItem;
  isOpen: boolean;
  onToggle: () => void;
  index: number;
}): ReactNode {
  const answerId = `faq-answer-${index}`;
  const questionId = `faq-question-${index}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: index * 0.08, ease }}
      className="border-b border-foreground/10"
    >
      <button
        type="button"
        id={questionId}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={answerId}
        className="w-full flex items-center justify-between py-6 text-left cursor-pointer group"
      >
        <span className="text-[16px] sm:text-[18px] font-semibold tracking-[-0.005em] leading-[1.5] text-foreground/90 group-hover:text-foreground transition-colors pr-8">
          {item.question}
        </span>
        <div className="shrink-0 w-6 h-6 flex items-center justify-center">
          <motion.div
            animate={{ rotate: isOpen ? 45 : 0 }}
            transition={{ duration: 0.2, ease }}
          >
            <Plus
              className="w-5 h-5 text-foreground/60 group-hover:text-foreground transition-colors"
              aria-hidden="true"
            />
          </motion.div>
        </div>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={answerId}
            role="region"
            aria-labelledby={questionId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease }}
            className="overflow-hidden"
          >
            <p className="pb-7 text-foreground/60 font-normal leading-[1.9] tracking-[0.015em] max-w-2xl text-[14.5px] sm:text-[15.5px]">
              {item.answer}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function FAQ(): ReactNode {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="relative w-full bg-background py-24 sm:py-32 overflow-hidden"
    >
      <div className="relative mx-auto max-w-7xl px-0 xl:px-12">
        <div className="px-8 sm:px-12">
          <div className="max-w-2xl mb-12">
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease }}
              className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-[1.24] tracking-[-0.025em] text-foreground"
            >
              常见问题
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.1, ease }}
              className="mt-4 text-[15px] sm:text-[16px] font-light text-foreground/55 leading-[1.8] tracking-[0.015em]"
            >
              关于本地存储、私有阿里云 OSS 同步与公开测试版安装说明。
            </motion.p>
          </div>

          <div className="border-t border-foreground/10">
            {faqs.map((faq, index) => (
              <FAQAccordionItem
                key={faq.question}
                item={faq}
                isOpen={openIndex === index}
                onToggle={() =>
                  setOpenIndex(openIndex === index ? null : index)
                }
                index={index}
              />
            ))}
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.2, ease }}
            className="mt-12 flex flex-col sm:flex-row sm:items-center gap-4"
          >
            <p className="text-[14px] font-normal text-foreground/55">遇到问题或有功能建议？</p>
            <a
              href={siteConfig.issuesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-2 text-[14px] text-foreground font-semibold tracking-[0.01em] hover:opacity-70 transition-opacity"
            >
              前往 GitHub 反馈
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </a>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

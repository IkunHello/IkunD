"use client";

import { useState, type ReactNode } from "react";
import { RotateCcw, Send, Sparkles } from "lucide-react";
import { motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

type EditableButton = {
  id: string;
  label: string;
  bg: string;
  height: number;
  radius: number;
};

const INITIAL_BUTTONS: EditableButton[] = [
  { id: "btn-1", label: "立即购买", bg: "#374151", height: 40, radius: 6 },
  { id: "btn-2", label: "确认下单", bg: "#1F2937", height: 42, radius: 4 },
];

const DEFAULT_PROMPT =
  "把选中画板里的主按钮改成蓝色，高度统一为 48，圆角设为 12。保留按钮文字。";

export function SectionAiMcp(): ReactNode {
  const [buttons, setButtons] = useState<EditableButton[]>(INITIAL_BUTTONS);
  const [selectedId, setSelectedId] = useState<string>("btn-1");
  const [applied, setApplied] = useState(false);

  const selectedButton: EditableButton =
    buttons.find((b) => b.id === selectedId) ?? INITIAL_BUTTONS[0]!;

  const handleRunPrompt = () => {
    setButtons((prev) =>
      prev.map((btn) => ({
        ...btn,
        bg: "#2563EB",
        height: 48,
        radius: 12,
      }))
    );
    setApplied(true);
  };

  const handleReset = () => {
    setButtons(INITIAL_BUTTONS);
    setSelectedId("btn-1");
    setApplied(false);
  };

  const updateSelected = (patch: Partial<EditableButton>) => {
    setButtons((prev) =>
      prev.map((btn) =>
        btn.id === selectedButton.id ? { ...btn, ...patch } : btn
      )
    );
  };

  return (
    <section
      id="ai-mcp"
      className="relative w-full overflow-hidden bg-[#040714] text-white py-24 sm:py-32"
    >
      {/* Restrained Brand Blue Glow */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-80 w-[760px] max-w-full rounded-full bg-[#2563EB]/20 blur-[130px]"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-6xl px-6 sm:px-8">
        <div className="max-w-2xl mx-auto text-left lg:text-center">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.08, ease }}
            className="text-3xl sm:text-4xl lg:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-white"
          >
            <span className="font-light text-white/80">免费AI生态</span>
            <br />
            <span className="font-bold text-white">高度集成MCP与对话式生成</span>
          </motion.h2>
        </div>

        {/* Interactive Editable Canvas Window */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.65, ease }}
          className="mt-12 rounded-md border border-white/12 bg-[#0B1020] shadow-2xl overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs">
            <span className="font-medium text-white/80">
              交互演示画布（可点击执行并手动编辑属性，非录屏）
            </span>
            <span className="text-[11px] text-[#93C5FD]">
              {applied ? "已按指令修改，点击按钮仍可继续微调" : "待执行指令"}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px]">
            {/* Editable Artboard */}
            <div className="p-5 sm:p-8 flex flex-col justify-between gap-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {buttons.map((btn, idx) => {
                  const isSelected = btn.id === selectedButton.id;
                  return (
                    <div
                      key={btn.id}
                      className="rounded-xl border border-white/10 bg-[#131B2E] p-4"
                    >
                      <div className="flex items-center justify-between text-[11px] text-white/45 mb-4">
                        <span>画板 {idx + 1} · 结算区</span>
                        <span className="tabular-nums">
                          H:{btn.height} / R:{btn.radius}
                        </span>
                      </div>
                      <div className="space-y-2 mb-5">
                        <div className="h-2.5 w-2/3 rounded bg-white/12" />
                        <div className="h-2.5 w-1/2 rounded bg-white/8" />
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedId(btn.id)}
                        style={{
                          backgroundColor: btn.bg,
                          height: `${btn.height}px`,
                          borderRadius: `${btn.radius}px`,
                        }}
                        className={`w-full text-sm font-semibold text-white transition-all cursor-pointer ${
                          isSelected
                            ? "ring-2 ring-[#60A5FA] ring-offset-2 ring-offset-[#131B2E]"
                            : "hover:opacity-90"
                        }`}
                      >
                        {btn.label}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Prompt Bar */}
              <div className="rounded-xl border border-[#2563EB]/40 bg-[#0A1020] p-3.5 sm:p-4">
                <div className="flex items-start gap-2.5 text-[13.5px] leading-[1.7] text-white/90">
                  <Sparkles className="w-4 h-4 text-[#60A5FA] shrink-0 mt-1" />
                  <p className="flex-1">{DEFAULT_PROMPT}</p>
                </div>
                <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/75 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    还原初始状态
                  </button>
                  <button
                    type="button"
                    onClick={handleRunPrompt}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    执行指令
                  </button>
                </div>
              </div>
            </div>

            {/* Live Editable Property Inspector */}
            <div className="border-t lg:border-t-0 lg:border-l border-white/10 bg-white/[0.02] p-5 text-left">
              <div className="text-[11px] font-semibold tracking-[0.08em] text-white/45 mb-4">
                图层属性（可手动编辑）
              </div>
              <div className="space-y-4 text-xs">
                <div>
                  <label
                    htmlFor="ai-btn-label"
                    className="block text-white/55 mb-1.5"
                  >
                    按钮文字
                  </label>
                  <input
                    id="ai-btn-label"
                    type="text"
                    value={selectedButton.label}
                    onChange={(e) => updateSelected({ label: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ai-btn-height"
                      className="block text-white/55 mb-1.5"
                    >
                      高度 (px)
                    </label>
                    <input
                      id="ai-btn-height"
                      type="number"
                      min={32}
                      max={64}
                      value={selectedButton.height}
                      onChange={(e) =>
                        updateSelected({
                          height: Math.max(32, Math.min(64, Number(e.target.value) || 40)),
                        })
                      }
                      className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ai-btn-radius"
                      className="block text-white/55 mb-1.5"
                    >
                      圆角 (px)
                    </label>
                    <input
                      id="ai-btn-radius"
                      type="number"
                      min={0}
                      max={28}
                      value={selectedButton.radius}
                      onChange={(e) =>
                        updateSelected({
                          radius: Math.max(0, Math.min(28, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <span className="block text-white/55 mb-1.5">填充颜色</span>
                  <div className="flex items-center gap-2">
                    {["#2563EB", "#1D4ED8", "#374151", "#111110"].map(
                      (color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => updateSelected({ bg: color })}
                          aria-label={`填充颜色 ${color}`}
                          style={{ backgroundColor: color }}
                          className={`h-6 w-6 rounded-full border cursor-pointer ${
                            selectedButton.bg === color
                              ? "border-white ring-2 ring-[#60A5FA]"
                              : "border-white/25"
                          }`}
                        />
                      )
                    )}
                    <span className="ml-auto text-[11px] text-white/60 tabular-nums">
                      {selectedButton.bg}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

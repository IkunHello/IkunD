"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Code2,
  Component,
  LayoutGrid,
  Layers,
  Presentation,
  Sliders,
  Workflow,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

const ease = [0.16, 1, 0.3, 1] as const;

type DesignTabId =
  | "ui"
  | "autolayout"
  | "components"
  | "whiteboard"
  | "slides"
  | "handoff";

type DesignTab = {
  id: DesignTabId;
  label: string;
  caption: string;
  demoDesc: string;
  icon: ReactNode;
};

const TABS: DesignTab[] = [
  {
    id: "ui",
    label: "界面设计",
    demoDesc: "调整商品卡片的图片、标题和价格",
    caption: "选中图层，直接调整细节。",
    icon: <Layers className="w-3.5 h-3.5" />,
  },
  {
    id: "autolayout",
    label: "自动布局",
    demoDesc: "拖动容器宽度",
    caption: "内容有变化，布局跟着调整。",
    icon: <LayoutGrid className="w-3.5 h-3.5" />,
  },
  {
    id: "components",
    label: "组件与变量",
    demoDesc: "修改主按钮样式",
    caption: "复用常用组件，统一页面样式。",
    icon: <Component className="w-3.5 h-3.5" />,
  },
  {
    id: "whiteboard",
    label: "白板",
    demoDesc: "梳理从浏览到下单的流程",
    caption: "先把购买路径画清楚。",
    icon: <Workflow className="w-3.5 h-3.5" />,
  },
  {
    id: "slides",
    label: "演示文稿",
    demoDesc: "并排展示改版前后的结算页",
    caption: "让每一次调整都有据可讲。",
    icon: <Presentation className="w-3.5 h-3.5" />,
  },
  {
    id: "handoff",
    label: "开发交付",
    demoDesc: "查看尺寸和颜色，导出图标",
    caption: "把开发需要的细节交代清楚。",
    icon: <Code2 className="w-3.5 h-3.5" />,
  },
];

const AUTO_INTERVAL_MS = 7000;

function StageCanvas({ activeTab }: { activeTab: DesignTabId }): ReactNode {
  const [cardPrice, setCardPrice] = useState("¥299");
  const [cardTitle, setCardTitle] = useState("轻量便携桌面台灯");
  const [containerWidth, setContainerWidth] = useState(82);
  const [primaryTone, setPrimaryTone] = useState<"#2563EB" | "#111110">(
    "#2563EB"
  );
  const [copiedSpec, setCopiedSpec] = useState(false);

  const layersByTab: Record<DesignTabId, string[]> = {
    ui: ["页面 / 首页改版", "  ↳ 商品卡片 / 主推款", "    • 商品主图", "    • 商品标题", "    • 价格与按钮"],
    autolayout: ["页面 / 商品列表", "  ↳ AutoLayout 容器", "    • 卡片 A", "    • 卡片 B", "    • 底部操作栏"],
    components: ["组件库 / 按钮", "  ↳ PrimaryButton", "    • Token: brand/primary", "    • 实例 × 3 已同步"],
    whiteboard: ["白板 / 购买路径", "  ↳ 节点：浏览商品", "  ↳ 节点：商品详情", "  ↳ 节点：确认订单"],
    slides: ["演示 / 改版评审", "  ↳ 01 现状痛点", "  ↳ 02 结算页前后对比", "  ↳ 03 交付清单"],
    handoff: ["切图标注 / 结算页", "  ↳ icon-cart.svg", "  ↳ PrimaryButton (48px)", "  ↳ 色值 #2563EB"],
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr_220px] min-h-[380px] sm:min-h-[430px] bg-white">
      {/* Left Layers Panel (hidden on small screens to focus active editing area) */}
      <div className="hidden lg:flex flex-col border-r border-border bg-[#FAFAFA] p-3.5 text-left">
        <div className="text-[11px] font-semibold tracking-[0.06em] text-foreground/45 mb-3">
          图层 · 轻物商城改版.fig
        </div>
        <div className="space-y-1.5 text-[12px]">
          {layersByTab[activeTab].map((layer, idx) => (
            <div
              key={layer}
              className={`rounded px-2 py-1.5 truncate ${
                idx === 1
                  ? "bg-[#2563EB]/10 text-[#2563EB] font-medium"
                  : "text-foreground/65"
              }`}
            >
              {layer}
            </div>
          ))}
        </div>
      </div>

      {/* Center Active Editing Canvas */}
      <div className="relative flex flex-col items-center justify-center bg-[#F4F5F7] p-5 sm:p-8 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeTab === "ui" && (
            <motion.div
              key="ui"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-sm rounded-xl border-2 border-[#2563EB] bg-white p-4 shadow-md relative"
            >
              <span className="absolute -top-3 left-3 rounded bg-[#2563EB] px-2 py-0.5 text-[10px] font-medium text-white">
                ProductCard · 320 × 288
              </span>
              <div className="h-32 w-full rounded-lg bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] flex items-center justify-center text-[#2563EB]/70 text-xs font-medium mb-3.5">
                商品主图 · 16:9 裁剪
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-foreground truncate">
                    {cardTitle}
                  </p>
                  <p className="text-xs text-foreground/50 mt-0.5">
                    无极调光 · Type-C 供电
                  </p>
                </div>
                <span className="text-[16px] font-bold text-[#2563EB] tabular-nums shrink-0">
                  {cardPrice}
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCardTitle((t) =>
                      t === "轻量便携桌面台灯"
                        ? "极简磁吸护眼台灯 Pro"
                        : "轻量便携桌面台灯"
                    );
                    setCardPrice((p) => (p === "¥299" ? "¥329" : "¥299"));
                  }}
                  className="flex-1 rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                >
                  点此切换商品文案与价格
                </button>
              </div>
            </motion.div>
          )}

          {activeTab === "autolayout" && (
            <motion.div
              key="autolayout"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-md flex flex-col items-center gap-4"
            >
              <div
                style={{ width: `${containerWidth}%` }}
                className="rounded-xl border-2 border-dashed border-[#2563EB] bg-white p-3.5 shadow-sm transition-[width] duration-150"
              >
                <div className="flex flex-wrap gap-2.5">
                  <div className="min-w-[110px] flex-1 rounded-lg bg-[#EFF6FF] p-3 text-left">
                    <div className="text-xs font-semibold text-foreground">
                      桌面台灯
                    </div>
                    <div className="text-[11px] text-[#2563EB] font-semibold mt-1">
                      ¥299
                    </div>
                  </div>
                  <div className="min-w-[110px] flex-1 rounded-lg bg-muted p-3 text-left">
                    <div className="text-xs font-semibold text-foreground">
                      无线充底座
                    </div>
                    <div className="text-[11px] text-foreground/60 font-semibold mt-1">
                      ¥159
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[#2563EB]/8 px-3 py-2 text-[11px] text-[#2563EB] font-medium">
                  <span>Gap: 10px · Wrap</span>
                  <span className="tabular-nums">
                    宽度 {Math.round(containerWidth * 4.2)}px
                  </span>
                </div>
              </div>
              <label className="flex items-center gap-3 text-xs text-foreground/70 bg-white px-4 py-2 rounded-full border border-border">
                <span>拖动容器宽度</span>
                <input
                  type="range"
                  min={52}
                  max={100}
                  value={containerWidth}
                  onChange={(e) => setContainerWidth(Number(e.target.value))}
                  aria-label="调整自动布局容器宽度"
                  className="w-28 sm:w-36 accent-[#2563EB] cursor-pointer"
                />
              </label>
            </motion.div>
          )}

          {activeTab === "components" && (
            <motion.div
              key="components"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-md space-y-3"
            >
              <div className="rounded-xl border border-[#2563EB]/40 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs mb-3">
                  <span className="font-semibold text-[#2563EB]">
                    主组件 · PrimaryButton
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPrimaryTone((c) =>
                        c === "#2563EB" ? "#111110" : "#2563EB"
                      )
                    }
                    className="rounded-full border border-border px-3 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    切换变量颜色 ({primaryTone})
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {["立即购买", "加入购物车", "去结算"].map((label) => (
                    <div
                      key={label}
                      style={{ backgroundColor: primaryTone }}
                      className="rounded-lg py-2.5 text-center text-xs font-semibold text-white transition-colors"
                    >
                      {label}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] text-foreground/50">
                  修改主组件变量后，首页、详情页与结算页的 3 处按钮实例同步更新。
                </p>
              </div>
            </motion.div>
          )}

          {activeTab === "whiteboard" && (
            <motion.div
              key="whiteboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-md"
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-center">
                {[
                  { step: "01", title: "浏览商品", note: "筛选与比价" },
                  { step: "02", title: "查看详情", note: "规格与评价" },
                  { step: "03", title: "加入购物袋", note: "凑单与优惠" },
                  { step: "04", title: "确认下单", note: "地址与支付" },
                ].map((node, i) => (
                  <div
                    key={node.step}
                    className={`rounded-xl border p-3 text-left shadow-xs ${
                      i === 3
                        ? "border-[#2563EB] bg-[#EFF6FF]"
                        : "border-border bg-white"
                    }`}
                  >
                    <span className="text-[10px] font-semibold text-[#2563EB] tabular-nums">
                      {node.step}
                    </span>
                    <div className="text-xs font-semibold text-foreground mt-1">
                      {node.title}
                    </div>
                    <div className="text-[11px] text-foreground/55 mt-0.5">
                      {node.note}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3.5 text-center text-xs text-foreground/55">
                流程节点与页面草图同处一个文件，评审通过后直接转入界面设计。
              </p>
            </motion.div>
          )}

          {activeTab === "slides" && (
            <motion.div
              key="slides"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-md rounded-xl border border-border bg-white p-4 shadow-md"
            >
              <div className="flex items-center justify-between text-[11px] text-foreground/50 pb-2.5 mb-3 border-b border-border">
                <span className="font-semibold text-foreground">
                  第 02 页 · 结算页改版对比
                </span>
                <span>16:9 演示模式</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-muted/60 p-3 text-left">
                  <span className="inline-block rounded bg-foreground/10 px-1.5 py-0.5 text-[10px] font-medium text-foreground/70">
                    改版前
                  </span>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="h-2.5 w-3/4 rounded bg-foreground/15" />
                    <div className="h-2.5 w-1/2 rounded bg-foreground/10" />
                    <div className="h-6 w-full rounded bg-foreground/20 mt-3" />
                  </div>
                  <p className="mt-2 text-[11px] text-foreground/55">
                    表单项分散，提交按钮折叠在首屏外
                  </p>
                </div>
                <div className="rounded-lg border border-[#2563EB]/40 bg-[#EFF6FF]/60 p-3 text-left">
                  <span className="inline-block rounded bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-medium text-white">
                    改版后
                  </span>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="h-2.5 w-4/5 rounded bg-[#2563EB]/30" />
                    <div className="h-2.5 w-2/3 rounded bg-[#2563EB]/20" />
                    <div className="h-6 w-full rounded bg-[#2563EB] mt-3" />
                  </div>
                  <p className="mt-2 text-[11px] text-foreground/70">
                    金额汇总置底固定，主操作一眼可见
                  </p>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === "handoff" && (
            <motion.div
              key="handoff"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease }}
              className="w-full max-w-md rounded-xl border border-border bg-white p-4 shadow-md text-left"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold text-foreground">
                  选中元素：提交订单按钮
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCopiedSpec(true);
                    setTimeout(() => setCopiedSpec(false), 1800);
                  }}
                  className="rounded-full bg-[#2563EB]/10 px-3 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-[#2563EB]/15 transition-colors cursor-pointer"
                >
                  {copiedSpec ? "已复制样式参数" : "复制样式参数"}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs mb-3">
                <div className="rounded-lg bg-muted/70 p-2.5">
                  <div className="text-[10px] text-foreground/45">尺寸</div>
                  <div className="font-semibold tabular-nums mt-0.5">
                    320 × 48
                  </div>
                </div>
                <div className="rounded-lg bg-muted/70 p-2.5">
                  <div className="text-[10px] text-foreground/45">圆角</div>
                  <div className="font-semibold tabular-nums mt-0.5">12px</div>
                </div>
                <div className="rounded-lg bg-muted/70 p-2.5">
                  <div className="text-[10px] text-foreground/45">填充色</div>
                  <div className="font-semibold text-[#2563EB] tabular-nums mt-0.5">
                    #2563EB
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-[11px] text-foreground/65">
                <span>导出切图：icon-cart.svg · @2x / @3x PNG</span>
                <span className="font-semibold text-[#2563EB]">SVG / PNG</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right Properties Inspector (hidden on small screens) */}
      <div className="hidden lg:flex flex-col border-l border-border bg-[#FAFAFA] p-3.5 text-left">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-foreground/45 mb-3">
          <Sliders className="w-3.5 h-3.5" />
          属性面板
        </div>
        <div className="space-y-2.5 text-xs">
          <div className="rounded-lg border border-border bg-white p-2.5">
            <div className="text-[10px] text-foreground/45">当前画板</div>
            <div className="font-medium text-foreground mt-0.5">
              轻物商城 · 改版项目
            </div>
          </div>
          <div className="rounded-lg border border-border bg-white p-2.5">
            <div className="text-[10px] text-foreground/45">品牌主色</div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className="h-3.5 w-3.5 rounded border border-border"
                style={{
                  backgroundColor:
                    activeTab === "components" ? primaryTone : "#2563EB",
                }}
              />
              <span className="font-medium tabular-nums">
                {activeTab === "components" ? primaryTone : "#2563EB"}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-white p-2.5">
            <div className="text-[10px] text-foreground/45">当前步骤</div>
            <div className="text-foreground/75 leading-[1.6] mt-0.5">
              {TABS.find((t) => t.id === activeTab)?.demoDesc}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SectionDesign(): ReactNode {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [manualStopped, setManualStopped] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    if (mq.matches) setIsPlaying(false);
    const onChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      if (e.matches) setIsPlaying(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!isPlaying || manualStopped || reducedMotion) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % TABS.length);
    }, AUTO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPlaying, manualStopped, reducedMotion]);

  const activeTab: DesignTab = TABS[activeIndex] ?? TABS[0]!;

  const handleManualSelect = (index: number) => {
    setActiveIndex(index);
    setManualStopped(true);
    setIsPlaying(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      handleManualSelect(nextIndex);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <section id="design" className="relative w-full bg-background py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <div className="flex flex-col items-center text-center max-w-2xl mx-auto">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.08, ease }}
            className="text-3xl sm:text-4xl md:text-[2.75rem] leading-[1.24] tracking-[-0.025em] text-foreground"
          >
            <span className="font-light text-foreground/80">从设计到交付</span>
            <br />
            <span className="font-bold text-accent">IkunD全链路解决</span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.14, ease }}
            className="mt-5 text-[15px] sm:text-[16px] font-light text-foreground/65 leading-[1.85] tracking-[0.015em]"
          >
            流程架构 -&gt; UIUX设计 -&gt; 代码导出 -&gt; 汇报演示PPT
          </motion.p>
        </div>

        {/* Tabs */}
        <div className="mt-12 flex justify-start sm:justify-center">
          <div
            role="tablist"
            aria-label="专业设计功能演示"
            className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-1 -mx-1 px-1"
          >
            {TABS.map((tab, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`design-tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`design-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => handleManualSelect(index)}
                  onKeyDown={(e) => handleKeyDown(e, index)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] tracking-[0.02em] transition-colors cursor-pointer border ${
                    selected
                      ? "bg-foreground text-background border-foreground font-semibold"
                      : "bg-muted/60 text-foreground/70 border-border hover:text-foreground hover:border-foreground/25 font-normal"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified Stage Window — Original Architectural Frame */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.65, ease }}
          role="tabpanel"
          id={`design-panel-${activeTab.id}`}
          aria-labelledby={`design-tab-${activeTab.id}`}
          className="mt-5 rounded-md border border-border bg-background shadow-sm overflow-hidden"
        >
          {/* Window Top Bar */}
          <div className="flex items-center justify-between gap-4 border-b border-border bg-neutral-900 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
              </div>
              <span className="truncate font-normal tracking-[0.02em] text-white/65">
                轻物商城改版.fig — {activeTab.label}
              </span>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.02em] text-blue-400">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              界面交互演示
            </span>
          </div>

          <StageCanvas activeTab={activeTab.id} />

          {/* Bottom Caption Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3.5">
            <div className="flex items-center gap-2 text-[13.5px] tracking-[0.01em]">
              <span className="font-semibold text-foreground">
                {activeTab.label}
              </span>
              <span className="text-foreground/30">·</span>
              <span className="font-light text-foreground/75">{activeTab.caption}</span>
            </div>
            <span className="text-xs font-normal tracking-[0.015em] text-foreground/50">
              演示内容：{activeTab.demoDesc}
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

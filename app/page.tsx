import { Footer } from "@/components/footer";
import { Hero } from "@/components/hero";
import { SectionAiMcp } from "@/components/section-ai-mcp";
import { SectionDesign } from "@/components/section-design";
import { SectionDownload } from "@/components/section-download";
import { SectionFigma } from "@/components/section-figma";
import { SectionStorage } from "@/components/section-storage";
import { createMetadata, siteConfig } from "@/lib/metadata";
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = createMetadata({
  title: `${siteConfig.name} - 免费在线设计工具`,
  description: siteConfig.description,
  path: "/",
});

export default function HomePage(): ReactNode {
  return (
    <>
      <main id="main-content" className="flex-1">
        <Hero />
        <SectionDesign />
        <SectionFigma />
        <SectionAiMcp />
        <SectionStorage />
        <SectionDownload />
      </main>
      <Footer />
    </>
  );
}

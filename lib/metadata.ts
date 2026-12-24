import type { Metadata } from "next";

export const siteConfig = {
  name: "IkunD",
  description:
    "打开就能用的本地优先桌面设计工具。免注册、零弹窗实时自动保存；支持 .fig 设计稿、白板与幻灯片，需要跨电脑同步时可连接自己的私有阿里云 OSS。",
  url: "https://ikundata.top",
  releasesUrl: "https://github.com/IkunHello/IkunD-Releases/releases",
  issuesUrl: "https://github.com/IkunHello/IkunD-Releases/issues",
  wechatKeyword: "IkunD免费云部署",
  keywords: [
    "IkunD",
    "本地设计工具",
    "Figma .fig",
    "桌面设计软件",
    "阿里云 OSS 同步",
    "离线 UI 设计",
    "白板",
    "幻灯片",
  ],
} as const;

export const baseMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} · 专业设计，无限自由`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: [...siteConfig.keywords],
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: "./brand/ikund-app-icon-dark.svg",
    apple: "./brand/ikund-app-icon-dark.svg",
  },
};

export function createMetadata({
  title,
  description,
  path = "/",
}: {
  title?: string;
  description?: string;
  path?: string;
}): Metadata {
  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
  };
}

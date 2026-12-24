import type { Metadata } from "next";

export const siteConfig = {
  name: "IkunD",
  description:
    "软件永久免费，完全自由开放的 AI 生态，功能齐全并持续自动更新，简单云端部署便于多设备使用，无缝衔接 Figma 等工具。",
  url: "https://ikund.cn",
  releasesUrl: "https://github.com/IkunHello/IkunD-Releases/releases",
  wechatName: "AI Building",
  communityKeyword: "IkunD",
  cloudTutorialKeyword: "IkunD免费云部署",
  /** 上线前将真实二维码放至 public/brand/wechat-qr.png 后改为 "./brand/wechat-qr.png" */
  wechatQrSrc: "./brand/wechat-qr.jpg" as string | null,
  /** 上线前替换为你的 B 站主页链接，并将二维码放至 public/brand/bilibili-qr.png */
  bilibiliUrl: "https://space.bilibili.com/364418045",
  bilibiliQrSrc: "./brand/bilibili-qr.png" as string | null,
  keywords: [
    "IkunD",
    "免费在线设计工具",
    "Figma 迁移",
    "AI 设计工具",
    "MCP 设计",
    "本地设计软件",
    "阿里云 OSS 同步",
  ],
} as const;

export const baseMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} - 免费在线设计工具`,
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

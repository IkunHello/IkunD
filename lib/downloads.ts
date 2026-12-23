export interface InstallerEntry {
  id: string;
  platform: string;
  arch: string;
  label: string;
  requirement: string;
  fileName: string;
  url: string;
  size: number;
  sha256: string;
}

export interface DownloadsManifest {
  schemaVersion: number;
  channel: string;
  version: string;
  pubDate: string;
  notes: string;
  signingStatus: string;
  checksumsUrl: string;
  installers: InstallerEntry[];
}

export const FALLBACK_MANIFEST: DownloadsManifest = {
  schemaVersion: 1,
  channel: "stable",
  version: "0.18.0-beta.2",
  pubDate: "2026-12-19T14:41:54Z",
  notes: "IkunD 本地桌面公开测试版（Preview），安装后直接进入个人工作台，无需注册登录。",
  signingStatus: "公开测试版（Tauri 自动更新已启用 minisign 签名校验）",
  checksumsUrl:
    "https://github.com/IkunHello/IkunD-Releases/releases/latest/download/SHA256SUMS.txt",
  installers: [
    {
      id: "windows-x64",
      platform: "windows",
      arch: "x64",
      label: "Windows (x64)",
      requirement: "Windows 10 / 11 (64-bit)",
      fileName: "IkunD_0.18.0-beta.2_x64-setup.exe",
      url: "https://github.com/IkunHello/IkunD-Releases/releases/latest/download/IkunD_0.18.0-beta.2_x64-setup.exe",
      size: 0,
      sha256: "查看 SHA256SUMS.txt",
    },
    {
      id: "macos-arm64",
      platform: "macos",
      arch: "arm64",
      label: "macOS (Apple Silicon)",
      requirement: "macOS 13.3+ (M1 / M2 / M3 / M4)",
      fileName: "IkunD_0.18.0-beta.2_aarch64.dmg",
      url: "https://github.com/IkunHello/IkunD-Releases/releases/latest/download/IkunD_0.18.0-beta.2_aarch64.dmg",
      size: 0,
      sha256: "查看 SHA256SUMS.txt",
    },
    {
      id: "macos-x64",
      platform: "macos",
      arch: "x64",
      label: "macOS (Intel)",
      requirement: "macOS 13.3+ (Intel x86_64)",
      fileName: "IkunD_0.18.0-beta.2_x64.dmg",
      url: "https://github.com/IkunHello/IkunD-Releases/releases/latest/download/IkunD_0.18.0-beta.2_x64.dmg",
      size: 0,
      sha256: "查看 SHA256SUMS.txt",
    },
  ],
};

export function detectRecommendedPlatform(): string | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return "windows-x64";
  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) return "macos-arm64";
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "安装包随发布自动填充";
  const mib = bytes / (1024 * 1024);
  return `${mib.toFixed(1)} MiB`;
}

export function formatReleaseDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 10);
}

export async function fetchDownloadsManifest(): Promise<DownloadsManifest> {
  try {
    const res = await fetch("./updates/stable/downloads.json", {
      cache: "no-cache",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as DownloadsManifest;
    if (data && Array.isArray(data.installers) && data.installers.length > 0) {
      return data;
    }
    return FALLBACK_MANIFEST;
  } catch {
    return FALLBACK_MANIFEST;
  }
}

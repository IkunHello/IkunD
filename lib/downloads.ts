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
  checksumsUrl: "https://dl.ikundata.top/latest/SHA256SUMS.txt",
  installers: [
    {
      id: "windows-x64",
      platform: "windows",
      arch: "x64",
      label: "Windows (x64)",
      requirement: "Windows 10 / 11 (64-bit)",
      fileName: "IkunD_0.18.0-beta.2_x64-setup.exe",
      url: "https://dl.ikundata.top/latest/IkunD_0.18.0-beta.2_x64-setup.exe",
      size: 21325986,
      sha256:
        "3e6a08a6ed8844ef293f463083f7360b057ad2789b2b39b102d85db04aa6349a",
    },
    {
      id: "macos-arm64",
      platform: "macos",
      arch: "arm64",
      label: "macOS (Apple Silicon)",
      requirement: "macOS 13.3+ (M1 / M2 / M3 / M4)",
      fileName: "IkunD_0.18.0-beta.2_aarch64.dmg",
      url: "https://dl.ikundata.top/latest/IkunD_0.18.0-beta.2_aarch64.dmg",
      size: 24056484,
      sha256:
        "511bcb75a74e1994993f25420f6d7c4bced67f5da1ac6780e5682dce91f52444",
    },
    {
      id: "macos-x64",
      platform: "macos",
      arch: "x64",
      label: "macOS (Intel)",
      requirement: "macOS 13.3+ (Intel x86_64)",
      fileName: "IkunD_0.18.0-beta.2_x64.dmg",
      url: "https://dl.ikundata.top/latest/IkunD_0.18.0-beta.2_x64.dmg",
      size: 24382127,
      sha256:
        "f0ef0d964c22bddc92b1a6c07d4d417f24d980159efb6cad402a3c474afdeb78",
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

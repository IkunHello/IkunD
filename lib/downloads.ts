export interface InstallerEntry {
  id: "windows-x64" | "macos-arm64" | "macos-x64";
  platform: "windows" | "macos";
  arch: "x64" | "arm64";
  label: string;
  shortLabel: string;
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

export interface PublicReleaseNote {
  tag: string;
  name: string;
  publishedAt: string;
  url: string;
  highlights: string[];
}

export type ClientDeviceKind =
  | "windows-x64"
  | "macos-arm64"
  | "macos-x64"
  | "macos-unknown"
  | "mobile"
  | "other";

export const FALLBACK_MANIFEST: DownloadsManifest = {
  schemaVersion: 1,
  channel: "stable",
  version: "0.18.0-beta.2",
  pubDate: "2026-12-19T14:41:54Z",
  notes: "公开测试版，下载安装后无需注册即可直接进入工作台。",
  signingStatus:
    "当前为公开测试版：Windows 与 macOS 尚未完成系统级商业公证，客户端自动更新已启用独立签名校验。",
  checksumsUrl: "https://dl.ikundata.top/v0.18.0-beta.2/SHA256SUMS.txt",
  installers: [
    {
      id: "windows-x64",
      platform: "windows",
      arch: "x64",
      label: "Windows (x64)",
      shortLabel: "Windows 64 位",
      requirement: "Windows 10 / 11 (64-bit)",
      fileName: "IkunD_0.18.0-beta.2_x64-setup.exe",
      url: "https://dl.ikundata.top/v0.18.0-beta.2/IkunD_0.18.0-beta.2_x64-setup.exe",
      size: 21325986,
      sha256:
        "3e6a08a6ed8844ef293f463083f7360b057ad2789b2b39b102d85db04aa6349a",
    },
    {
      id: "macos-arm64",
      platform: "macos",
      arch: "arm64",
      label: "macOS (Apple Silicon)",
      shortLabel: "macOS Apple 芯片",
      requirement: "macOS 13.3+ (M1 / M2 / M3 / M4)",
      fileName: "IkunD_0.18.0-beta.2_aarch64.dmg",
      url: "https://dl.ikundata.top/v0.18.0-beta.2/IkunD_0.18.0-beta.2_aarch64.dmg",
      size: 24056484,
      sha256:
        "511bcb75a74e1994993f25420f6d7c4bced67f5da1ac6780e5682dce91f52444",
    },
    {
      id: "macos-x64",
      platform: "macos",
      arch: "x64",
      label: "macOS (Intel)",
      shortLabel: "macOS Intel 芯片",
      requirement: "macOS 13.3+ (Intel x86_64)",
      fileName: "IkunD_0.18.0-beta.2_x64.dmg",
      url: "https://dl.ikundata.top/v0.18.0-beta.2/IkunD_0.18.0-beta.2_x64.dmg",
      size: 24382127,
      sha256:
        "f0ef0d964c22bddc92b1a6c07d4d417f24d980159efb6cad402a3c474afdeb78",
    },
  ],
};

export function isValidInstaller(entry: InstallerEntry): boolean {
  if (!entry.url || !entry.fileName) return false;
  if (/\.(sig|tar\.gz|json|txt)$/i.test(entry.fileName)) return false;
  if (!/\.(exe|dmg|msi)$/i.test(entry.fileName)) return false;
  return true;
}

export function isValidSha256(hash: string): boolean {
  return /^[a-f0-9]{64}$/i.test(hash.trim());
}

export function detectClientDevice(): ClientDeviceKind {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";

  if (
    /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua) ||
    (platform === "MacIntel" && navigator.maxTouchPoints > 1)
  ) {
    return "mobile";
  }

  if (/Win/i.test(platform) || /Windows/i.test(ua)) {
    return "windows-x64";
  }

  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) {
    // 浏览器无法可靠区分 macOS Apple Silicon 与 Intel 芯片，交由用户显式选择
    return "macos-unknown";
  }

  return "other";
}

export function detectRecommendedPlatform(): string | null {
  const kind = detectClientDevice();
  if (kind === "windows-x64") return "windows-x64";
  if (kind === "macos-arm64" || kind === "macos-unknown") return "macos-arm64";
  if (kind === "macos-x64") return "macos-x64";
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "以发布页为准";
  const mib = bytes / (1024 * 1024);
  return `${mib.toFixed(1)} MB`;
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
    const validInstallers = Array.isArray(data?.installers)
      ? data.installers.filter(isValidInstaller)
      : [];
    if (validInstallers.length > 0) {
      return {
        ...FALLBACK_MANIFEST,
        ...data,
        installers: validInstallers.map((item) => {
          const fallback = FALLBACK_MANIFEST.installers.find(
            (f) => f.id === item.id
          );
          return {
            ...fallback,
            ...item,
            shortLabel:
              item.shortLabel || fallback?.shortLabel || item.label,
          };
        }),
      };
    }
    return FALLBACK_MANIFEST;
  } catch {
    return FALLBACK_MANIFEST;
  }
}

function extractReleaseHighlights(body: string): string[] {
  if (!body) return [];
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\s#]+/, "").trim())
    .filter((line) => line.length > 0 && !/^sha256/i.test(line));
  return lines.slice(0, 2);
}

/** 构建期读取 GitHub 公开发布记录，失败时返回空数组（不虚构版本、不展示内部报错） */
export async function fetchPublicReleasesBuildTime(): Promise<
  PublicReleaseNote[]
> {
  try {
    const res = await fetch(
      "https://api.github.com/repos/IkunHello/IkunD-Releases/releases?per_page=3",
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "IkunD-Website",
        },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return [];
    const raw = (await res.json()) as Array<{
      tag_name?: string;
      name?: string;
      published_at?: string;
      html_url?: string;
      body?: string;
      draft?: boolean;
    }>;
    if (!Array.isArray(raw)) return [];

    return raw
      .filter((r) => !r.draft && Boolean(r.tag_name))
      .slice(0, 3)
      .map((r) => {
        const highlights = extractReleaseHighlights(r.body || "");
        return {
          tag: r.tag_name || "",
          name: r.name || r.tag_name || "",
          publishedAt: formatReleaseDate(r.published_at || ""),
          url:
            r.html_url ||
            "https://github.com/IkunHello/IkunD-Releases/releases",
          highlights:
            highlights.length > 0
              ? highlights
              : [`${r.tag_name} 公开发布版本`],
        };
      });
  } catch {
    return [];
  }
}

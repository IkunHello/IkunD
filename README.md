# IkunD 官方网站

IkunD 本地优先桌面设计工具的独立静态官网（Next.js 16 + Tailwind CSS 4 + Three.js）。

## 本地开发

```bash
bun install
bun run dev
```

## 静态导出构建

```bash
bun run build
```

构建完成后，静态站点会输出到 `out/` 目录，可直接部署到任意静态托管平台（如 Cloudflare Pages、Vercel、GitHub Pages、阿里云 OSS 静态网站或 Nginx）。

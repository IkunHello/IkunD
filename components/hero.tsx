"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Download, Shield } from "lucide-react";
import { motion } from "motion/react";
import * as THREE from "three";
import {
  detectRecommendedPlatform,
  FALLBACK_MANIFEST,
  fetchDownloadsManifest,
  type DownloadsManifest,
} from "@/lib/downloads";

const ease = [0.16, 1, 0.3, 1] as const;

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Black-Blue Interactive Aurora Shader for IkunD
const fragmentShader = `
  uniform float iTime;
  uniform vec2 iResolution;
  uniform vec2 iMouse;
  varying vec2 vUv;

  #define PI 3.141592654

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0/6.0, 1.0/3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ *ns.x + ns.yyyy;
    vec4 y = y_ *ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
  }

  void main() {
    vec2 uv = vUv;
    uv.x *= iResolution.x / iResolution.y;

    float t = iTime * 0.15;

    vec2 mouse = iMouse;
    mouse.x *= iResolution.x / iResolution.y;

    vec2 toMouse = uv - mouse;
    float dist = length(toMouse);
    float influence = exp(-dist * dist * 2.0) * 0.12;
    vec2 displacement = toMouse * influence / (dist + 0.1);
    vec2 displacedUv = uv + displacement;

    // Deep midnight obsidian-navy base
    vec3 col = vec3(0.012, 0.020, 0.055);

    float beam1 = snoise(vec3(displacedUv.x * 1.5 + t * 0.5, displacedUv.y * 0.8 - t * 0.2, t * 0.3));
    float beam2 = snoise(vec3(displacedUv.x * 2.0 - t * 0.3, displacedUv.y * 0.6 + t * 0.1, t * 0.2 + 10.0));
    float beam3 = snoise(vec3(displacedUv.x * 1.2 + t * 0.2, displacedUv.y * 1.0 - t * 0.15, t * 0.25 + 20.0));

    float verticalFade = pow(1.0 - uv.y, 1.5);
    float verticalFade2 = pow(1.0 - uv.y, 2.5);

    float light1 = smoothstep(0.0, 0.8, beam1 * verticalFade);
    float light2 = smoothstep(0.0, 0.7, beam2 * verticalFade);
    float light3 = smoothstep(0.0, 0.6, beam3 * verticalFade2);

    // Pure Black-Blue spectrum: cobalt, electric royal blue, sapphire, indigo, sky cyan
    vec3 cobalt   = vec3(0.06, 0.32, 0.96);
    vec3 royal    = vec3(0.10, 0.44, 1.00);
    vec3 indigo   = vec3(0.16, 0.24, 0.82);
    vec3 sapphire = vec3(0.04, 0.22, 0.72);
    vec3 skyCyan  = vec3(0.08, 0.68, 0.96);

    float xPos = uv.x / (iResolution.x / iResolution.y);

    col += cobalt   * light1 * 0.65 * smoothstep(0.65, 0.15, xPos);
    col += royal    * light1 * 0.55 * smoothstep(0.25, 0.5, xPos) * smoothstep(0.75, 0.5, xPos);
    col += indigo   * light2 * 0.42 * smoothstep(0.35, 0.6, xPos);
    col += sapphire * light3 * 0.55 * smoothstep(0.5, 0.85, xPos);
    col += skyCyan  * light2 * 0.36 * smoothstep(0.65, 1.0, xPos);

    // Electric blue bottom-center glow
    float centerGlow = exp(-pow((xPos - 0.5) * 2.0, 2.0)) * verticalFade2;
    col += vec3(0.14, 0.48, 0.98) * centerGlow * 0.36;

    float vignette = 1.0 - pow(length(uv - vec2(0.5 * iResolution.x / iResolution.y, 0.5)) * 0.8, 2.0);
    col *= max(vignette, 0.32);

    col = pow(col, vec3(0.92));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function Hero(): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const frameIdRef = useRef<number>(0);

  const [manifest, setManifest] = useState<DownloadsManifest>(FALLBACK_MANIFEST);
  const [recommendedId, setRecommendedId] = useState<string | null>(null);

  useEffect(() => {
    setRecommendedId(detectRecommendedPlatform());
    void fetchDownloadsManifest().then(setManifest);
  }, []);

  const recommendedInstaller = manifest.installers.find(
    (item) => item.id === recommendedId
  );

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const uniforms = {
      iTime: { value: 0 },
      iResolution: { value: new THREE.Vector2(width, height) },
      iMouse: { value: new THREE.Vector2(0.5, 0.5) },
    };

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    const targetMouse = { x: 0.5, y: 0.5 };
    const currentMouse = { x: 0.5, y: 0.5 };

    function handleMouseMove(e: MouseEvent) {
      const rect = container.getBoundingClientRect();
      targetMouse.x = (e.clientX - rect.left) / rect.width;
      targetMouse.y = 1.0 - (e.clientY - rect.top) / rect.height;
    }
    container.addEventListener("mousemove", handleMouseMove);

    const startTime = Date.now();
    function animate() {
      currentMouse.x += (targetMouse.x - currentMouse.x) * 0.08;
      currentMouse.y += (targetMouse.y - currentMouse.y) * 0.08;
      uniforms.iMouse.value.set(currentMouse.x, currentMouse.y);

      uniforms.iTime.value = (Date.now() - startTime) * 0.001;
      renderer.render(scene, camera);
      frameIdRef.current = requestAnimationFrame(animate);
    }
    animate();

    function handleResize() {
      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight;
      renderer.setSize(newWidth, newHeight);
      uniforms.iResolution.value.set(newWidth, newHeight);
    }
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(frameIdRef.current);
      window.removeEventListener("resize", handleResize);
      container.removeEventListener("mousemove", handleMouseMove);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <section
      id="top"
      className="relative min-h-dvh w-full overflow-hidden bg-[#040714]"
    >
      <div
        ref={containerRef}
        className="absolute inset-0"
        aria-hidden="true"
      />
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-6 sm:px-8">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 0.25, ease }}
          className="relative w-full max-w-270 lg:h-116 py-10 lg:py-0"
        >
          <div className="absolute top-0 left-0 right-0 h-px bg-white/12" />
          <div className="absolute bottom-0 left-0 right-0 h-px bg-white/12" />
          <div className="absolute left-0 top-0 bottom-0 w-px bg-white/12" />
          <div className="absolute right-0 top-0 bottom-0 w-px bg-white/12" />

          <div className="absolute -left-0.75 -top-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -right-0.75 -top-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -left-0.75 -bottom-0.75 w-1.5 h-1.5 bg-white" />
          <div className="absolute -right-0.75 -bottom-0.75 w-1.5 h-1.5 bg-white" />

          <div className="absolute top-0 right-full h-px bg-white/10 w-screen" />
          <div className="absolute top-0 left-full h-px bg-white/10 w-screen" />
          <div className="absolute bottom-0 right-full h-px bg-white/10 w-screen" />
          <div className="absolute bottom-0 left-full h-px bg-white/10 w-screen" />

          <div className="absolute left-0 bottom-full w-px bg-white/10 h-screen" />
          <div className="absolute left-0 top-full w-px bg-white/10 h-screen" />
          <div className="absolute right-0 bottom-full w-px bg-white/10 h-screen" />
          <div className="absolute right-0 top-full w-px bg-white/10 h-screen" />

          <div className="relative w-full h-full flex flex-col items-start lg:items-center justify-center pointer-events-auto px-4 lg:px-6">
            <motion.a
              href="#download"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.25, ease }}
              className="cursor-pointer flex items-center gap-2 pl-4 pr-3 py-1.5 bg-white/95 rounded-full mb-7 hover:bg-white transition-colors"
            >
              <span className="text-xs font-medium tracking-[0.02em] text-black/85 tabular-nums">
                公开测试版 v{manifest.version} · Windows &amp; macOS 独立桌面端
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-black/45" />
            </motion.a>

            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.45, ease }}
              className="text-[2.5rem] sm:text-[3.5rem] md:text-[4.25rem] text-white text-left lg:text-center leading-[1.18] tracking-[-0.03em] max-w-4xl"
            >
              <span className="block font-bold text-white">
                设计稿留在自己手里
              </span>
              <span className="block mt-1.5 font-light text-white/80 tracking-[-0.015em]">
                本地优先的现代设计工具
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.65, ease }}
              className="mt-6 text-[15px] sm:text-[17px] font-light text-white/65 text-left lg:text-center max-w-2xl leading-[1.85] tracking-[0.015em]"
            >
              免注册、零弹窗实时自动保存到独立数据目录。支持 .fig 设计稿、白板与幻灯片；需要跨电脑同步时，可连接你自己的私有阿里云 OSS。
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.85, ease }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 mt-10 w-full sm:w-auto"
            >
              <a
                href={recommendedInstaller ? recommendedInstaller.url : "#download"}
                rel={recommendedInstaller ? "noopener noreferrer" : undefined}
                className="cursor-pointer h-12 px-7 text-[14px] font-semibold tracking-[0.02em] bg-white text-black rounded-full hover:bg-white/90 active:scale-[0.97] transition-all duration-150 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {recommendedInstaller
                  ? `下载 ${recommendedInstaller.label}`
                  : "选择系统下载"}
              </a>
              <a
                href="#download"
                className="cursor-pointer h-12 px-6 text-[14px] font-normal tracking-[0.02em] text-white/85 border border-white/25 rounded-full hover:text-white hover:bg-white/10 active:scale-[0.97] transition-all duration-150 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                查看全部平台与 SHA-256 校验
              </a>
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 1.05, ease }}
              className="flex items-center gap-2 mt-7 text-xs sm:text-[13px] font-normal tracking-[0.02em] text-white/50"
            >
              <Shield className="w-3.5 h-3.5 shrink-0 text-blue-300/80" />
              下载安装无需关注公众号 · 安装即进个人工作台 · 无账号绑定与云端收费
            </motion.p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

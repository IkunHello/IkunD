"use client";

import { CommunityModalProvider } from "@/components/community-modal";
import { SmoothScroll } from "@/components/smooth-scroll";
import { ReducedMotionProvider } from "@/lib/motion";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }): ReactNode {
  return (
    <ReducedMotionProvider>
      <CommunityModalProvider>
        <SmoothScroll>{children}</SmoothScroll>
      </CommunityModalProvider>
    </ReducedMotionProvider>
  );
}

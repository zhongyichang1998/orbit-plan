"use client";

import * as React from "react";
import { createPortal } from "react-dom";

interface ClientPortalProps {
  children: React.ReactNode;
}

/**
 * 客户端安全的 Portal 容器：挂载后直挂 document.body，
 * 避免首屏 SSR 直接渲染浮层导致 React #418 水合告警，
 * 同时彻底脱离祖先 transform / backdrop-filter / overflow 包含块。
 */
export function ClientPortal({ children }: ClientPortalProps) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

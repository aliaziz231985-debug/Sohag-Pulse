import React from 'react';
import { cn } from '../../utilities/cn';

export type ScrollRevealVariant = 'up' | 'scale' | 'tilt' | 'start' | 'end' | 'fade';

export interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  direction?: 'up' | 'fade' | 'start';
  variant?: ScrollRevealVariant;
  threshold?: number;
}

/**
 * Lightweight pass-through wrapper kept for API compatibility.
 * Renders immediately with zero IntersectionObservers, zero layout reads,
 * and zero scroll-time transitions for buttery 60fps scrolling.
 */
export function ScrollReveal({ children, className }: ScrollRevealProps) {
  return <div className={cn(className)}>{children}</div>;
}

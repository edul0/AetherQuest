import React from "react";

type CardProps = {
  className?: string;
  children?: React.ReactNode;
  glass?: boolean;
  hover?: boolean;
};

export function Card({ className = "", children, glass = false, hover = false }: CardProps) {
  const glassClass = glass ? "aq-surface" : "aq-surface aq-surface-solid";
  const hoverClass = hover ? "aq-lift" : "";

  return <div className={`${glassClass} ${hoverClass} ${className}`}>{children}</div>;
}

export function CardHeader({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  return <div className={`border-b border-aq px-5 py-4 md:px-6 ${className}`}>{children}</div>;
}

export function CardContent({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  return <div className={`px-5 py-4 md:px-6 ${className}`}>{children}</div>;
}

export function CardFooter({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  return <div className={`border-t border-aq px-5 py-4 md:px-6 ${className}`}>{children}</div>;
}

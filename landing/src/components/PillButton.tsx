import type { ReactNode } from "react";

/**
 * The pill is wrapped in `.btn-border-wrap`, which owns the rotating conic
 * gradient. The wrapper is what makes the border possible: the gradient is
 * painted on a 3px-padded ::before and masked out of its middle, so only the
 * border ring shows.
 */
export function PillButton({
  href,
  children,
  variant = "solid",
  icon,
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: "solid" | "project";
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <span className={`btn-border-wrap ${className}`.trim()}>
      <a className={`pill pill--${variant}`} href={href}>
        <span className="pill-label">
          {children}
          {icon ? <span className="pill-icon">{icon}</span> : null}
        </span>
      </a>
    </span>
  );
}

export function ChevronIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M6.5 3.5 12 9l-5.5 5.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

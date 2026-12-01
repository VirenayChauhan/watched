import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    width: 18,
    height: 18,
    "aria-hidden": true,
    ...props,
  };
}

export function ShieldCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </svg>
  );
}

export function ShieldOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z" />
      <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
    </svg>
  );
}

export function Lock(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.8a4 4 0 018 0v2.7" />
      <path d="M12 14.5v2.5" />
    </svg>
  );
}

export function Eye(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

export function EyeOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 3l18 18" />
      <path d="M10.6 6.1A9.6 9.6 0 0112 5.8c6 0 9.5 6.2 9.5 6.2a17 17 0 01-3.2 4M6.2 7.9A16.4 16.4 0 002.5 12S6 18.2 12 18.2c1.4 0 2.6-.3 3.7-.8" />
      <path d="M9.6 9.8a3 3 0 004.3 4.2" />
    </svg>
  );
}

export function User(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 20c.6-3.6 3.5-5.6 7.2-5.6s6.6 2 7.2 5.6" />
    </svg>
  );
}

export function Users(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9.5" cy="8.5" r="3.2" />
      <path d="M3.2 19.4c.5-3.2 3.1-5 6.3-5s5.8 1.8 6.3 5" />
      <path d="M16 5.6a3 3 0 010 5.8M17.4 14.6c2 .6 3.3 2.2 3.6 4.6" />
    </svg>
  );
}

export function Camera(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 8.8A2.3 2.3 0 015.3 6.5h1.9l1.2-2h6.8l1.2 2h1.9A2.3 2.3 0 0121 8.8v8.7a2.3 2.3 0 01-2.3 2.3H5.3A2.3 2.3 0 013 17.5V8.8z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function CameraOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 3l18 18" />
      <path d="M21 8.8v8.7a2.3 2.3 0 01-2.3 2.3H5.3A2.3 2.3 0 013 17.5V8.8A2.3 2.3 0 015.3 6.5h2M10 6.5h4.9l1.2-2h0" />
      <path d="M9.2 9.6a3.5 3.5 0 004.9 4.9" />
    </svg>
  );
}

export function ArrowRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 12h15M13.5 6.5L19.5 12l-6 5.5" />
    </svg>
  );
}

export function Download(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.5v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4.5 18.5h15" />
    </svg>
  );
}

export function FileOpen(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-5.5-5.5z" />
      <path d="M13.5 3.5V9H19" />
      <path d="M9 13.5h6M12 16.5v-6" />
    </svg>
  );
}

export function Activity(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 12.5h3.6L9 6.5l3.4 11L15 12.5h6" />
    </svg>
  );
}

export function Clock(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.6V12l3 2" />
    </svg>
  );
}

export function Alert(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 4.5l8.5 15H3.5l8.5-15z" />
      <path d="M12 10v4M12 16.8v.2" />
    </svg>
  );
}

export function Check(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12.5l4.5 4.5L19.5 6.5" />
    </svg>
  );
}

export function Close(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function Server(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="4" width="17" height="6.5" rx="2" />
      <rect x="3.5" y="13.5" width="17" height="6.5" rx="2" />
      <path d="M7 7.2h.01M7 16.7h.01" />
    </svg>
  );
}

export function Fingerprint(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.8c-3 0-5.5 1.4-7 3.4M12 3.8c3 0 5.5 1.4 7 3.4" />
      <path d="M8.2 20.2c-.8-1.5-1.2-3.1-1.2-4.9 0-1.4.3-2.6.9-3.7" />
      <path d="M15.8 20.2c.8-1.5 1.2-3.1 1.2-4.9 0-2.7-2.2-4.9-5-4.9s-5 2.2-5 4.9" />
      <path d="M12 15.3c.9 0 1.6.7 1.6 1.6 0 1.2-.3 2.3-.8 3.3" />
    </svg>
  );
}

export function Copy(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" />
      <path d="M15.5 5.5H6.7A2.2 2.2 0 004.5 7.7v8.8" />
    </svg>
  );
}

export function Spark(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9L5.2 10.3l4.9-1.9L12 3.5z" />
      <path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
    </svg>
  );
}

export function Terminal(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M7 9.5l2.8 2.6L7 14.7M12.5 15h4" />
    </svg>
  );
}

export function Play(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 5.5l10 6.5-10 6.5v-13z" />
    </svg>
  );
}

export function Stop(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
    </svg>
  );
}

export function Wifi(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 9.2a13 13 0 0117 0M6.6 12.6a8.6 8.6 0 0110.8 0M9.6 15.9a4.2 4.2 0 014.8 0" />
      <path d="M12 19.2h.01" />
    </svg>
  );
}

export function LinkIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10 13.5a3.5 3.5 0 005 0l2.6-2.6a3.5 3.5 0 00-5-5L11.4 7" />
      <path d="M14 10.5a3.5 3.5 0 00-5 0L6.4 13a3.5 3.5 0 005 5l1.2-1.1" />
    </svg>
  );
}

export function Refresh(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20 12a8 8 0 11-2.4-5.7" />
      <path d="M20 4.5V9h-4.5" />
    </svg>
  );
}

export function Github(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width={18} height={18} aria-hidden {...props}>
      <path d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49v-1.72c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.1-1.5-1.1-1.5-.9-.63.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.88 1.55 2.3 1.1 2.87.84.09-.66.35-1.1.63-1.36-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 015 0c1.9-1.33 2.74-1.05 2.74-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9v2.82c0 .27.18.6.69.49A10.06 10.06 0 0022 12.25C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

/** A hand, for hand control. Same path as the landing page's button. */
export function Hand(props: IconProps) {
  return (
    <svg
      width={17}
      height={17}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M6.4 8.6V4.9a1.15 1.15 0 0 1 2.3 0v3.5m0 0V3.6a1.15 1.15 0 0 1 2.3 0v4.8m0 0V4.6a1.15 1.15 0 0 1 2.3 0v5.2m0 0V7.1a1.15 1.15 0 0 1 2.3 0v5.2c0 2.9-2.1 5.1-5 5.1-2.4 0-4-1.3-5.2-3.4L4 11.6a1.2 1.2 0 0 1 2-1.3l.4.6" />
    </svg>
  );
}

import type { ReactNode } from "react";

// Line icons ported from design/index.html (24 × 24, drawn with the text colour).
const PATHS = {
  clients: <path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6" />,
  approve: <path d="M2.5 12.5l4 4 8-8M10.5 16.5l1 1 9-9" />,
  verify: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4" />,
  expenses: <path d="M5 6h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zM3 10h18M7 15h4" />,
  team: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 010 6M21 20c0-2-1-4-3-4.5" />
    </>
  ),
  inbox: <path d="M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5" />,
  today: <path d="M6 4h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2zM8 12l3 3 5-6" />,
  journal: <path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11" />,
  invoice: <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4" />,
  partners: (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16" cy="10" r="2.5" />
      <path d="M2 20c0-3 3-5 6-5s6 2 6 5M14 20c.3-2 1.6-3.5 3.5-3.5 2 0 3.5 1.5 4 3.5" />
    </>
  ),
  bank: <path d="M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18" />,
  reconcile: <path d="M4 7h11M4 12h7M4 17h11M15 13l2 2 4-4" />,
  vat: <path d="M7 3h10v18l-3-2-2 2-2-2-3 2zM10 8l4 6M10.5 13.5h0M13.5 8.5h0" />,
  reports: <path d="M5 20V10M12 20V4M19 20v-7" />,
  accounts: <path d="M4 5h4M4 12h4M4 19h4M11 5h9M11 12h9M11 19h9" />,
  lock: <path d="M7 10h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2v-6a2 2 0 012-2zM8 10V7a4 4 0 018 0v3" />,
  importExport: <path d="M8 4v12M4 8l4-4 4 4M16 20V8M12 16l4 4 4-4" />,
  audit: <path d="M12 7v5l3 2M3.5 12a8.5 8.5 0 102.5-6L3 9M3 4v5h5" />,
  summary: <path d="M4 19h16M7 16v-5M12 16V6M17 16v-8" />,
  upload: <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />,
  receipt: <path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3" />,
  salary: (
    <>
      <path d="M5 6h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zM6.5 9.5h0M17.5 15.5h0" />
      <circle cx="12" cy="12.5" r="2.5" />
    </>
  ),
  equipment: <path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8" />,
  deadline: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </>
  ),
  yearEnd: <path d="M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM4 10h16M9 3v4M15 3v4M9 15l2 2 4-4" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1V21a2 2 0 01-4 0v-.1A1.6 1.6 0 007.4 19.4l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.6 1.6 0 003 13.9H3a2 2 0 010-4h.1A1.6 1.6 0 004.6 7.4l-.1-.1a2 2 0 112.8-2.8l.1.1A1.6 1.6 0 0010 3V3a2 2 0 014 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1A1.6 1.6 0 0021 10h.1a2 2 0 010 4h-.1a1.6 1.6 0 00-1.6 1z" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 113.6 2.2c-.7.4-1.1.9-1.1 1.8M12 16.8v.01" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  signOut: <path d="M9 4H6a2 2 0 00-2 2v12a2 2 0 002 2h3M14 16l4-4-4-4M18 12H9" />,
  pin: <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  chevronDown: <path d="M7 10l5 5 5-5" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  calendar: <path d="M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM4 10h16M9 3v4M15 3v4" />,
  moon: <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={`shell-icon ${className ?? ""}`} viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

// The Kontix mark from public/logo-mark.svg. The "C" takes the text colour, so it
// works in both themes. The mask cuts the gaps where the gold bars cross the "C".
export function LogoMark() {
  return (
    <svg className="shell-logo" viewBox="0 0 64 64" aria-hidden="true">
      <mask id="kontix-logo-gaps" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="white" />
        <rect x="2" y="24.5" width="42" height="4" stroke="black" strokeWidth="4" />
        <rect x="2" y="35.5" width="42" height="4" stroke="black" strokeWidth="4" />
      </mask>
      <path mask="url(#kontix-logo-gaps)" d="M55 17 A25 25 0 1 0 55 47 L43 47 A17 17 0 1 1 43 17 Z" fill="currentColor" />
      <g className="shell-logo-bars">
        <rect x="2" y="24.5" width="3" height="4" rx=".5" opacity=".45" />
        <rect x="8" y="24.5" width="6" height="4" rx=".5" opacity=".7" />
        <rect x="17" y="24.5" width="27" height="4" rx=".5" />
        <rect x="2" y="35.5" width="3" height="4" rx=".5" opacity=".45" />
        <rect x="8" y="35.5" width="6" height="4" rx=".5" opacity=".7" />
        <rect x="17" y="35.5" width="27" height="4" rx=".5" />
      </g>
    </svg>
  );
}

import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export const IconTv = (p: P) => (
  <svg {...base} viewBox="0 0 30 26" {...p}>
    <rect x="1.5" y="5" width="27" height="19.5" rx="5" fill="currentColor" stroke="none" opacity="0.18" />
    <rect x="1.5" y="5" width="27" height="19.5" rx="5" />
    <rect x="5" y="8.5" width="15.5" height="12.5" rx="3.2" fill="#FFB000" stroke="none" />
    <circle cx="24.4" cy="11" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="24.4" cy="16" r="1.4" fill="currentColor" stroke="none" />
    <path d="M10 1.5 15 5l5-3.5" />
  </svg>
);

export const IconFootball = (p: P) => (
  <svg {...base} {...p}>
    <ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-35 12 12)" />
    <path d="M8.6 15.4 15.4 8.6M10 12.4l1.6 1.6M11.6 10.8l1.6 1.6M13.2 9.2l1.6 1.6" />
  </svg>
);

export const IconSoccer = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="m12 7.6 3.4 2.5-1.3 4h-4.2l-1.3-4Z" fill="currentColor" />
    <path d="M12 7.6V2.6M15.4 10.1l4.6-1.6M14.1 14.1l2.9 4M9.9 14.1l-2.9 4M8.6 10.1 4 8.5" />
  </svg>
);

export const IconPlay = (p: P) => (
  <svg {...base} {...p}>
    <path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconExternal = (p: P) => (
  <svg {...base} {...p}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

export const IconEmbed = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="4.5" width="18" height="15" rx="3" />
    <path d="m10 9-3 3 3 3M14 9l3 3-3 3" />
  </svg>
);

export const IconSignal = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="2" fill="currentColor" />
    <path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2" />
  </svg>
);

export const IconLeft = (p: P) => (
  <svg {...base} {...p}>
    <path d="M15 5 8 12l7 7" />
  </svg>
);

export const IconRight = (p: P) => (
  <svg {...base} {...p}>
    <path d="m9 5 7 7-7 7" />
  </svg>
);

export const IconBack = (p: P) => (
  <svg {...base} {...p}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);

export const IconStar = ({ filled, ...p }: P & { filled?: boolean }) => (
  <svg {...base} {...p}>
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9Z" fill={filled ? 'currentColor' : 'none'} />
  </svg>
);

export const IconCheck = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.2 2.7 2.7L16.2 9.4" />
  </svg>
);

export const IconAlert = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 3.5 2.8 19.5h18.4Z" />
    <path d="M12 10v4.2M12 17.2v.1" />
  </svg>
);

export const IconQuestion = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 16.8v.1" />
  </svg>
);

export const IconDots = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" strokeDasharray="2 3.2" />
  </svg>
);

export const IconOffline = (p: P) => (
  <svg {...base} {...p}>
    <path d="M2.5 8.5a14 14 0 0 1 5-3M21.5 8.5a14 14 0 0 0-9.7-4M5.5 12a9 9 0 0 1 3-2M18.5 12a9 9 0 0 0-2.1-1.6M9 15.5a4.5 4.5 0 0 1 6 0M12 19.2v.1M3 3l18 18" />
  </svg>
);

export const IconLibrary = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M3 9h18M8 13h8M8 16.5h5" />
  </svg>
);

export const IconPlus = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconDownload = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);

export const IconUpload = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 16V5M7 10l5-5 5 5M5 20h14" />
  </svg>
);

export const IconRetry = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
  </svg>
);

export const IconClose = (p: P) => (
  <svg {...base} {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const IconCalendar = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <rect x="7" y="13" width="3" height="3" rx="0.8" fill="currentColor" stroke="none" />
    <rect x="13.5" y="13" width="3" height="3" rx="0.8" fill="currentColor" stroke="none" opacity="0.5" />
  </svg>
);

export const IconMenu = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 7h16M4 12h16M4 17h10" />
  </svg>
);

export const IconTrophy = (p: P) => (
  <svg {...base} {...p}>
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20.5h7M10 17h4" />
  </svg>
);

export const IconPin = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </svg>
);

export const IconTvMini = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="7" width="18" height="13" rx="3" />
    <path d="M9 3l3 3.5L15 3" />
  </svg>
);

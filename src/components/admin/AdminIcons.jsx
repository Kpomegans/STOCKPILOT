import React from 'react';

const BASE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true
};

export function AdminIcon({ name, size = 18, className = '' }) {
  const s = { width: size, height: size, className };

  switch (name) {
    case 'grid':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'home':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case 'bolt':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z" />
        </svg>
      );
    case 'tasks':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M9 6h11M9 12h11M9 18h11" />
          <path d="m4 6 1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
        </svg>
      );
    case 'users':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'card':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M2 10h20" />
        </svg>
      );
    case 'userPlus':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="8.5" cy="7" r="4" />
          <path d="M20 8v6M23 11h-6" />
        </svg>
      );
    case 'coin':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10M9.5 9.5c0-1 1.1-1.5 2.5-1.5s2.5.6 2.5 1.7c0 2.3-5 1.8-5 4.1 0 1.2 1.1 1.8 2.5 1.8s2.5-.6 2.5-1.6" />
        </svg>
      );
    case 'refresh':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      );
    case 'alert':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <path d="M12 9v4M12 17h.01" />
        </svg>
      );
    case 'clock':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'lock':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case 'xCircle':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15 9-6 6M9 9l6 6" />
        </svg>
      );
    case 'checkCircle':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </svg>
      );
    case 'minusCircle':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12h8" />
        </svg>
      );
    case 'trendUp':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="m3 17 6-6 4 4 8-8" />
          <path d="M15 7h6v6" />
        </svg>
      );
    case 'store':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M3 9l1.5-5h15L21 9" />
          <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 12v8h14v-8" />
        </svg>
      );
    case 'percent':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M19 5 5 19" />
          <circle cx="7" cy="7" r="2.5" />
          <circle cx="17" cy="17" r="2.5" />
        </svg>
      );
    case 'box':
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
          <path d="m3 8 9 5 9-5M12 13v8" />
        </svg>
      );
    case 'x':
    default:
      return (
        <svg viewBox="0 0 24 24" {...BASE} {...s}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
  }
}

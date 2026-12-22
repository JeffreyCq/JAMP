import React from 'react'

// Small stroke icon set, drawn on a 24×24 grid. Emoji render differently on
// every OS; these inherit the text colour of whatever holds them.
const PATHS = {
  settings: 'M4 7h10 M18 7h2 M4 17h4 M12 17h8 M16 4.5v5 M10 14.5v5',
  command: 'M9 9h6v6H9z M9 9H7a2 2 0 1 1 2-2z M15 9V7a2 2 0 1 1 2 2z M15 15h2a2 2 0 1 1-2 2z M9 15v2a2 2 0 1 1-2-2z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  save: 'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M7 3v5h8V3 M7 21v-7h10v7',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  paste: 'M9 3h6v4H9z M9 5H6v16h12V5h-3',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  format: 'M4 6h16 M9 12h11 M9 18h11 M4 12h1 M4 18h1',
  minify: 'M4 12h16 M9 4l3 4 3-4 M9 20l3-4 3 4',
  wrench: 'M14.5 5.5a4.5 4.5 0 0 0-5.9 5.9L3 17v4h4l5.6-5.6a4.5 4.5 0 0 0 5.9-5.9l-3 3-3.5-1-1-3.5z',
  sparkles: 'M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8z M19 16v5 M16.5 18.5h5',
  sort: 'M7 4v16 M3 16l4 4 4-4 M13 6h8 M13 12h6 M13 18h4',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2',
  key: 'M14 4a6 6 0 0 1 0 12c-1 0-2-.2-2.8-.7L9 17.5H7V20H3v-4l5.7-5.2A6 6 0 0 1 14 4z M16 8h.01',
  compare: 'M12 3v18 M4 7h4 M4 12h4 M4 17h4 M16 7h4 M16 12h4 M16 17h4',
  import: 'M12 3v12 M8 11l4 4 4-4 M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  query: 'M4 5h16l-6 7v6l-4 2v-8z',
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14z M20 20l-4-4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
  export: 'M12 15V3 M8 7l4-4 4 4 M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  file: 'M14 3H6v18h12V7z M14 3v4h4',
  filePlus: 'M14 3H6v18h12V7z M14 3v4h4 M12 11v6 M9 14h6',
  wand: 'M4 20L15 9 M14 4v2 M19 9h2 M17 6l2-2 M13 8l3 3',
  tools: 'M4 8h16v12H4z M9 8V4h6v4 M4 13h16',
  pin: 'M12 16v6 M8 3h8l-1 7 3 4v2H6v-2l3-4z',
  lines: 'M4 6h16 M4 10h10 M4 14h16 M4 18h10',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
  terminal: 'M3 5h18v14H3z M7 10l3 2-3 2 M13 15h4',
  heart: 'M12 20s-8-4.700-8-10.500A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.500C20 15.300 12 20 12 20z',
  sunset: 'M3 18h18 M7 18a5 5 0 0 1 10 0 M12 4v6 M9 7l3 3 3-3 M6 21h12',
  close: 'M6 6l12 12 M18 6L6 18',
  plus: 'M12 5v14 M5 12h14',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  warning: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  check: 'M5 12l5 5 9-10'
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 15, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

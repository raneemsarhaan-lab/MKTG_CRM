/**
 * Spec 029: the sheet's right-click menu icons, as in Google Sheets (design/sheet-context-menu.html).
 * 18 px stroke icons in currentColor, so a greyed line greys its icon too.
 */
import type { ReactNode } from 'react'

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

export const MI = {
  cut: <I><circle cx="6" cy="18" r="3" /><circle cx="18" cy="18" r="3" /><path d="M8.5 16 20 4M15.5 16 4 4" /></I>,
  copy: <I><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10" /></I>,
  paste: <I><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4h6v3H9z" /></I>,
  plus: <I><path d="M12 5v14M5 12h14" /></I>,
  bin: <I><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></I>,
  clear: <I><path d="M8 5h12M8 12h12M8 19h12M4 5h.01M4 12h.01M4 19h.01" /></I>,
  archive: <I><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></I>,
  filter: <I><path d="M4 5h16l-6 8v6l-4-2v-4z" /></I>,
  sortAsc: <I><path d="M7 4v16M4 17l3 3 3-3M14 6h6M14 12h4M14 18h2" /></I>,
  sortDesc: <I><path d="M7 20V4M4 7l3-3 3 3M14 6h2M14 12h4M14 18h6" /></I>,
  open: <I><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></I>,
  history: <I><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" /></I>,
  link: <I><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></I>,
  comment: <I><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8v8M8 12h8" /></I>,
  more: <I><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></I>,
  hide: <I><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 21 12a14 14 0 0 1-2.5 3.4M6.6 6.6A14 14 0 0 0 3 12a10 10 0 0 0 13.4 5.4" /></I>,
  rowH: <I><path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" /></I>,
  colW: <I><path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" /></I>,
  rename: <I><path d="M4 20h4L19 9l-4-4L4 16z" /></I>,
  field: <I><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></I>,
  task: <I><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></I>,
  validation: <I><path d="M4 6h10M4 12h7M4 18h10M16 15l2 2 4-4" /></I>,
}

/* Flat lemon glyphs (also the no-WebGL fallback for the 3D lemon). */
import { esc } from '../util.js';

export const logoSlice = (size = 26) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="44" fill="var(--zest)" stroke="var(--ink)" stroke-width="6"/>
  <circle cx="50" cy="50" r="31" fill="var(--pith)"/>
  <g stroke="var(--zest)" stroke-width="7" stroke-linecap="round"><path d="M50 26v48M26 50h48M33 33l34 34M67 33L33 67"/></g></svg>`;

export function lemonFruit(size = 22, label = ''){
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>
    <path d="M2.4 12C2.4 10.9 3.2 9.9 4.3 9.6 5.7 6.8 8.6 5 12 5s6.3 1.8 7.7 4.6c1.1.3 1.9 1.3 1.9 2.4s-.8 2.1-1.9 2.4C18.3 17.2 15.4 19 12 19s-6.3-1.8-7.7-4.6C3.2 14.1 2.4 13.1 2.4 12Z" fill="var(--zest)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M13.6 5.4c-.4-2.1 1.3-3.5 3.5-3.3.1 2-1.4 3.4-3.5 3.3Z" fill="var(--leaf)" stroke="var(--ink)" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M5.6 10.6c1-1.7 2.5-2.8 4.3-3.3" fill="none" stroke="var(--pith)" stroke-width="1.3" stroke-linecap="round"/></svg>`;
}
export const lemonSpinner = () => `<svg class="spin" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="42" fill="var(--zest)" stroke="var(--ink)" stroke-width="5"/><circle cx="50" cy="50" r="29" fill="var(--pith)"/>
  <g stroke="var(--zest)" stroke-width="6" stroke-linecap="round"><path d="M50 27v46M27 50h46M34 34l32 32M66 34L34 66"/></g></svg>`;

export const ico = {
  chevron: `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  dots: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  locate: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>`,
  share: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`,
  star: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z"/></svg>`,
  play: `<path d="M7 4.5v15l13-7.5z"/>`,
  pause: `<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>`,
  expand: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shrink: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 3v6H3M15 3v6h6M21 15h-6v6M3 15h6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7.5 10V7.7a4.5 4.5 0 0 1 9 0V10M6 10h12v10H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  unlock: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M15.8 10V7.7a4.5 4.5 0 0 0-8.3-2.4M6 10h12v10H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
};

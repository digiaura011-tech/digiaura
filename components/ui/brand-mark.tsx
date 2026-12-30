import { useId } from "react";

/**
 * DG AURA brand mark: a rounded tile with an "aura" ring — teal to violet.
 * Decorative; the wordmark next to it carries the accessible name.
 */
export function BrandMark({ className = "size-8" }: { className?: string }) {
  const id = `dga-mark-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#7c6cf2" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#121726" stroke={`url(#${id})`} strokeOpacity="0.5" />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke={`url(#${id})`} strokeWidth="2.6" />
      <circle cx="16" cy="16" r="3.2" fill={`url(#${id})`} />
      <circle cx="23.2" cy="9.4" r="1.6" fill="#2dd4bf" />
    </svg>
  );
}

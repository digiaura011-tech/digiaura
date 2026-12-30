/** DG AURA logo mark (design template): a ring ("aura") around a dot. Decorative. */
export function LogoMark({ dark = false, className = "size-8" }: { dark?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill={dark ? "#FFFFFF14" : "#0B0E17"} />
      <circle cx="16" cy="16" r="8" fill="none" stroke="#2DD4BF" strokeWidth="3" />
      <circle cx="16" cy="16" r="2.5" fill="#7C6CF2" />
    </svg>
  );
}

/**
 * Class strings copied from the template's design system
 * (website templat/src/components/ui/Button.tsx and Field.tsx) so the
 * listing, search and product pages match it exactly. The app-wide .btn /
 * .field-input classes in app/globals.css are left as they are for the other
 * pages and the admin.
 */
const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-55 active:translate-y-px";

const buttonVariants = {
  primary: "bg-aura-600 text-white shadow-card hover:bg-aura-700",
  secondary: "border border-line-strong bg-white text-ink-950 hover:border-ink-300 hover:bg-paper",
} as const;

const buttonSizes = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-11 px-5 text-[15px]",
  lg: "h-13 px-7 text-base",
} as const;

export function tplButton(
  variant: keyof typeof buttonVariants = "primary",
  size: keyof typeof buttonSizes = "md",
  extra = "",
): string {
  return `${buttonBase} ${buttonVariants[variant]} ${buttonSizes[size]} ${extra}`.trim();
}

export const tplInput =
  "h-11 w-full rounded-lg border border-line-strong bg-white px-3.5 text-[15px] text-ink-950 placeholder:text-ink-300 transition-[border-color,box-shadow] duration-150 hover:border-ink-300 focus:border-aura-600 focus:ring-3 focus:ring-aura-600/15 focus:outline-none focus-visible:outline-none";

/** Template --shadow-lift (slightly softer than the app's). */
export const tplShadowLift = "shadow-[0_8px_24px_-6px_rgb(18_23_38/0.14),0_2px_6px_rgb(18_23_38/0.06)]";

/**
 * Storefront account-area field styling (login, forgot/reset password,
 * change password, sign out) in the DG AURA design system. Same export names
 * as `form-fields.ts`, which the admin area keeps using unchanged.
 */

export const labelClass = "mb-1.5 block text-sm font-semibold text-ink-950";

export const inputClass =
  "h-11 w-full rounded-lg border border-line-strong bg-white px-3.5 text-[15px] text-ink-950 placeholder:text-ink-300 transition-[border-color,box-shadow] duration-150 hover:border-ink-300 focus:border-aura-600 focus:ring-3 focus:ring-aura-600/15 focus:outline-none focus-visible:outline-none aria-[invalid=true]:border-red-700";

export const errorClass = "mt-1.5 text-sm font-medium text-red-700";

export const formErrorClass = "rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700";

export const successClass = "rounded-xl bg-aura-50 p-5 text-ink-700";

export const primaryButtonClass =
  "inline-flex h-13 w-full items-center justify-center gap-2 rounded-lg bg-aura-600 px-7 text-base font-semibold whitespace-nowrap text-white shadow-card transition-[background-color,box-shadow,transform] duration-150 hover:bg-aura-700 active:translate-y-px disabled:pointer-events-none disabled:opacity-55";

export const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line-strong bg-white px-5 text-[15px] font-semibold whitespace-nowrap text-ink-950 transition-colors hover:border-ink-300 hover:bg-paper disabled:pointer-events-none disabled:opacity-55";

export const textLinkClass = "link";

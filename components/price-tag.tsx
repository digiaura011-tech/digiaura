import { formatUsd } from "@/lib/site";
import { savingPercent } from "@/components/product-kind";

/**
 * Price with the real compare-at price struck through (FR-1.1). "Save x%" is
 * computed from the two stored prices, never typed in.
 */
export function PriceTag({
  price,
  compareAt,
  size = "md",
}: {
  price: number;
  compareAt: number | null;
  size?: "md" | "lg";
}) {
  const save = savingPercent(price, compareAt);
  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <span
        className={`tabular font-sans font-bold text-ink-950 ${size === "lg" ? "text-4xl" : "text-lg"}`}
      >
        {formatUsd(price)}
      </span>
      {save > 0 && compareAt !== null ? (
        <>
          <span className={`tabular text-ink-500 line-through ${size === "lg" ? "text-lg" : "text-sm"}`}>
            <span className="sr-only">Original price </span>
            {formatUsd(compareAt)}
          </span>
          <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-xs font-bold text-[#5C4200]">
            Save {save}%
          </span>
        </>
      ) : null}
    </div>
  );
}

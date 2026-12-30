import { NotFoundContent } from "@/components/not-found-content";

/**
 * Segment 404 for `notFound()` on this route. Rendered inside the (store)
 * layout, so the site header, footer and <main> come from the layout.
 */
export default function NotFound() {
  return <NotFoundContent what="product" />;
}

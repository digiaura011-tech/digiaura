import { NotFoundContent } from "@/components/not-found-content";

/**
 * Segment 404 for `notFound()` on this route. Rendered inside the (checkout)
 * layout, so the checkout header, footer and <main> come from the layout.
 */
export default function NotFound() {
  return <NotFoundContent />;
}

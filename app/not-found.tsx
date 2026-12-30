import { NotFoundContent } from "@/components/not-found-content";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

/**
 * Root 404 for unmatched URLs (no (store) layout applies here, so this page
 * adds the header, footer and <main> itself). `notFound()` on product and
 * checkout routes uses their segment not-found files inside the store layout.
 * Next.js keeps the 404 status and adds `noindex`.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <SiteHeader />
      <main id="main" className="flex-1">
        <NotFoundContent />
      </main>
      <SiteFooter />
    </div>
  );
}

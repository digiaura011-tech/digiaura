import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CheckoutFlow,
  type CheckoutCustomer,
  type CheckoutPaymentMethod,
} from "@/components/checkout/checkout-flow";
import { getSessionUser } from "@/lib/auth";
import { getProductBySlug } from "@/lib/catalog-data";
import { NOINDEX_ROBOTS, SUPPORT_EMAIL } from "@/lib/site";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

/**
 * Checkout page — Stage 1 (FR-4.1, T3.1). Read-only render: product summary,
 * active payment methods, form shell. DB writes happen only after mount when
 * the client calls the startOrder server action (no orders for crawlers or
 * link prefetch). Unpublished products and products in inactive subcategories
 * are hidden by products_public + RLS → 404.
 */
export const dynamic = "force-dynamic";

type CheckoutPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: CheckoutPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return { title: "Product not found", robots: NOINDEX_ROBOTS };
  }
  return {
    title: `Checkout — ${product.title}`,
    robots: NOINDEX_ROBOTS,
  };
}

type PaymentMethodRow = {
  id: string;
  name: string;
  instructions: string;
  logo_path: string | null;
};

async function getActivePaymentMethods(): Promise<CheckoutPaymentMethod[]> {
  const supabase = createPublicClient();
  const result = await supabase
    .from("payment_methods")
    .select("id, name, instructions, logo_path")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .returns<PaymentMethodRow[]>();
  if (result.error) {
    console.error(`[checkout] payment methods query failed: ${result.error.message}`);
    return [];
  }
  return (result.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    logoPath: row.logo_path,
  }));
}

async function getCheckoutCustomer(): Promise<CheckoutCustomer> {
  const empty: CheckoutCustomer = { loggedIn: false, email: "", fullName: "", phone: "" };
  try {
    const user = await getSessionUser();
    if (!user) return empty;

    let fullName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
    let phone = "";
    try {
      const supabase = await createClient();
      const profile = await supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", user.id)
        .maybeSingle<{ full_name: string | null; phone: string | null }>();
      if (profile.data) {
        fullName = profile.data.full_name ?? fullName;
        phone = profile.data.phone ?? "";
      }
    } catch {
      // Profile read is best-effort prefill only.
    }

    return {
      loggedIn: true,
      email: user.email ?? "",
      fullName,
      phone,
    };
  } catch {
    return empty;
  }
}

export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const [paymentMethods, customer] = await Promise.all([
    getActivePaymentMethods(),
    getCheckoutCustomer(),
  ]);
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

  return (
    <div className="relative isolate overflow-hidden pb-16">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 -z-10 h-[420px] bg-[linear-gradient(180deg,#DDF3EF_0%,rgb(221_243_239/0.5)_50%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute -top-32 right-[8%] -z-10 size-[420px] rounded-full bg-violet-glow/15 blur-[110px]"
      />
      <div className="container-page py-8 sm:py-12">
        <CheckoutFlow
          product={{
            slug: product.slug,
            title: product.title,
            priceUsd: product.price_usd,
            coverImagePath: product.cover_image_path,
            subcategoryName: product.subcategory_name,
            rootCategoryName: product.root_category_name,
            subcategorySlug: product.subcategory_slug,
            rootCategorySlug: product.root_category_slug,
            compareAtPriceUsd: product.compare_at_price_usd,
          }}
          paymentMethods={paymentMethods}
          customer={customer}
          turnstileSiteKey={turnstileSiteKey}
          supportEmail={SUPPORT_EMAIL}
        />
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { MethodManager, type MethodView } from "@/components/admin/method-manager";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS } from "@/lib/site";

/**
 * `/admin/payment-methods` (FR-6.7, T6.9): CRUD for checkout payment methods
 * with the zero-active warning (checkout is unusable when none is active —
 * the same warning is a system banner on every admin page). Guarded by
 * app/admin/layout.tsx; mutations re-check in actions.
 */
export const metadata: Metadata = {
  title: "Payment methods",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

type OrderRow = { payment_method_id: string | null };

export default async function AdminPaymentMethodsPage() {
  const admin = createAdminClient();

  const [methodsResult, ordersResult] = await Promise.all([
    admin
      .from("payment_methods")
      .select("id, name, instructions, logo_path, sort_order, active")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    // Order counts drive the delete guard (history keeps its snapshot).
    admin.from("orders").select("payment_method_id").not("payment_method_id", "is", null),
  ]);
  if (methodsResult.error) {
    console.error(`[admin] payment methods load failed: ${methodsResult.error.message}`);
    throw new Error("Could not load payment methods.");
  }
  if (ordersResult.error) {
    console.error(`[admin] method order counts failed: ${ordersResult.error.message}`);
    throw new Error("Could not load payment method usage.");
  }

  const methods = (methodsResult.data ?? []) as MethodView[];
  const orderCounts: Record<string, number> = {};
  for (const row of (ordersResult.data ?? []) as OrderRow[]) {
    if (!row.payment_method_id) continue;
    orderCounts[row.payment_method_id] = (orderCounts[row.payment_method_id] ?? 0) + 1;
  }

  const activeCount = methods.filter((row) => row.active).length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Payment methods</h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          What customers pick from at checkout — name, instructions, optional logo, order and
          active flag. Inactive methods stay in order history but disappear from checkout.
        </p>
      </header>

      {activeCount === 0 ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800"
        >
          No active payment methods — checkout is unusable until you activate or create one.
        </div>
      ) : null}

      <MethodManager methods={methods} orderCounts={orderCounts} />
    </div>
  );
}

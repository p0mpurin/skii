import { LanguagePicker } from "@/components/app-language";
import { serverUi } from "@/lib/app-language-server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { CircleAlert, Clock3 } from "lucide-react";
import { repository } from "@/lib/repository";
import { refreshCheckout } from "@/lib/stripe-connect";
import { CheckoutPending } from "@/components/checkout-pending";
import { Button } from "@/components/ui";
export async function generateMetadata() {
  const { tr } = await serverUi();
  return {
    title: tr("Booking payment · SkiOffice"),
    robots: { index: false, follow: false },
    referrer: "no-referrer" as const,
  };
}
export const dynamic = "force-dynamic";
export default async function CheckoutReturn({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const { tr } = await serverUi();
  const [{ token }, query] = await Promise.all([params, searchParams]);
  if (!/^[a-f\d-]{36}$/i.test(token)) notFound();
  if (!query.cancelled)
    try {
      await refreshCheckout(token);
    } catch {
      /* Webhook can still confirm asynchronously. */
    }
  const s = await repository.read();
  const r = s.reservations.find((r) => r.voucher === token);
  const hold = r && s.office.checkouts.find((c) => c.reservationId === r.id);
  if (!r || !hold) notFound();
  if (hold.status === "paid") redirect("/voucher/" + encodeURIComponent(token));
  return (
    <main className="voucher-page">
      <div className="app-language-page no-print">
        <LanguagePicker />
      </div>
      <section className="panel checkout-state">
        <span
          className={
            "tile-icon " + (hold.status === "expired" ? "amber" : "blue")
          }
        >
          {hold.status === "expired" ? (
            <CircleAlert size={20} />
          ) : (
            <Clock3 size={20} />
          )}
        </span>
        <h1>
          {hold.status === "expired"
            ? tr("Checkout closed")
            : query.cancelled
              ? tr("Checkout was cancelled")
              : tr("Confirming your payment")}
        </h1>
        <p>
          {hold.status === "expired"
            ? tr(
                "The selected time is available again. Start a new booking to try another checkout.",
              )
            : query.cancelled
              ? tr(
                  "You can release the held lesson or check if payment completed.",
                )
              : tr("Your voucher will appear when Stripe confirms payment.")}
        </p>
        {hold.status !== "expired" && (
          <CheckoutPending token={token} canCancel={!!query.cancelled} />
        )}
        <Button asChild variant="outline">
          <Link href="/storefront">{tr("Back to lessons")}</Link>
        </Button>
      </section>
    </main>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, MountainSnow } from "lucide-react";
import { repository } from "@/lib/repository";
import { bookingContact, euro, formatDay, lessonName } from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { PrintReceipt } from "@/components/guest-booking";
import { Button } from "@/components/ui";
export const metadata = {
  title: "Payment receipt · SkiOffice",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export const dynamic = "force-dynamic";
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const s = await repository.read();
  const r = s.reservations.find((r) => r.voucher === token);
  if (!r || isAwaitingCheckout(s, r.id)) notFound();
  const entries = s.payments
    .filter((p) => p.reservationId === r.id)
    .toSorted((a, b) => a.at.localeCompare(b.at));
  if (!entries.length) notFound();
  const holder = bookingContact(s, r);
  const paid = entries.reduce(
    (n, p) => n + (p.allocation?.gross ?? p.cents),
    0,
  );
  return (
    <main className="receipt-page">
      <article className="voucher receipt sheet-print">
        <header className="receipt-header">
          <div>
            <span className="receipt-kicker">
              <MountainSnow size={20} /> {s.settings.name}
            </span>
            <h1>Payment receipt</h1>
            <p>
              RC-{r.id} · {s.demo ? "Demonstration · " : ""}Payment record
            </p>
          </div>
          <span className="tile-icon blue">
            <FileText size={21} />
          </span>
        </header>
        <div className="receipt-meta">
          <div>
            <small>School</small>
            <strong>{s.settings.legalName || s.settings.name}</strong>
            {s.settings.taxId && <span>Tax ID · {s.settings.taxId}</span>}
          </div>
          <div>
            <small>Customer</small>
            <strong>{holder?.name ?? "Guest"}</strong>
            <span>
              Booking {r.id} · {lessonName(s, r)}
            </span>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Transaction</th>
                <th>Method</th>
                <th className="align-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((p) => (
                <tr key={p.id}>
                  <td>
                    {formatDay(p.businessDate, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </td>
                  <td>{p.kind}</td>
                  <td>{p.method}</td>
                  <td className="align-right">
                    {euro(p.allocation?.gross ?? p.cents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="receipt-total">
          <span>Net customer payment</span>
          <strong>{euro(paid)}</strong>
        </div>
        <p className="receipt-legal">
          Use this payment record for reconciliation. The fiscal invoice or
          commercial document is issued separately through the school’s fiscal
          provider.
        </p>
      </article>
      <div className="receipt-actions no-print">
        <PrintReceipt />
        <Button variant="outline" asChild>
          <Link href={"/voucher/" + encodeURIComponent(token)}>
            Open booking
          </Link>
        </Button>
      </div>
    </main>
  );
}

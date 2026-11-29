import { LanguagePicker } from "@/components/app-language";
import { serverUi } from "@/lib/app-language-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, MountainSnow } from "lucide-react";
import { repository } from "@/lib/repository";
import { bookingContact, euro, formatDay, lessonName } from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { PrintReceipt } from "@/components/guest-booking";
import { Button } from "@/components/ui";
export async function generateMetadata() {
  const { tr } = await serverUi();
  return {
    title: tr("Payment receipt · SkiOffice"),
    robots: { index: false, follow: false },
    referrer: "no-referrer" as const,
  };
}
export const dynamic = "force-dynamic";
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { tr, language } = await serverUi();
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
      <div className="app-language-page no-print">
        <LanguagePicker />
      </div>
      <article className="voucher receipt sheet-print">
        <header className="receipt-header">
          <div>
            <span className="receipt-kicker">
              <MountainSnow size={20} /> {s.settings.name}
            </span>
            <h1>{tr("Payment receipt")}</h1>
            <p>
              {tr("RC-")}
              {r.id} · {s.demo ? tr("Demonstration · ") : ""}
              {tr("Payment record")}
            </p>
          </div>
          <span className="tile-icon blue">
            <FileText size={21} />
          </span>
        </header>
        <div className="receipt-meta">
          <div>
            <small>{tr("School")}</small>
            <strong>{s.settings.legalName || s.settings.name}</strong>
            {s.settings.taxId && (
              <span>
                {tr("Tax ID ·")} {s.settings.taxId}
              </span>
            )}
          </div>
          <div>
            <small>{tr("Customer")}</small>
            <strong>{holder?.name ?? tr("Guest")}</strong>
            <span>
              {tr("Booking")} {r.id} · {tr(lessonName(s, r))}
            </span>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{tr("Date")}</th>
                <th>{tr("Transaction")}</th>
                <th>{tr("Method")}</th>
                <th className="align-right">{tr("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((p) => (
                <tr key={p.id}>
                  <td>
                    {formatDay(
                      p.businessDate,
                      {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      },
                      language,
                    )}
                  </td>
                  <td>{tr(p.kind)}</td>
                  <td>{tr(p.method)}</td>
                  <td className="align-right">
                    {euro(p.allocation?.gross ?? p.cents, language)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="receipt-total">
          <span>{tr("Net customer payment")}</span>
          <strong>{euro(paid, language)}</strong>
        </div>
        <p className="receipt-legal">
          {tr(
            "Use this payment record for reconciliation. The fiscal invoice or commercial document is issued separately through the school’s fiscal provider.",
          )}
        </p>
      </article>
      <div className="receipt-actions no-print">
        <PrintReceipt />
        <Button variant="outline" asChild>
          <Link href={"/voucher/" + encodeURIComponent(token)}>
            {tr("Open booking")}
          </Link>
        </Button>
      </div>
    </main>
  );
}

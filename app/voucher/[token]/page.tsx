import { serverUi } from "@/lib/app-language-server";
import { LanguagePicker } from "@/components/app-language";
import { notFound } from "next/navigation";
import { repository } from "@/lib/repository";
import { active, allocation } from "@/lib/model";
import { customerVoucher } from "@/lib/rules";
import { isAwaitingCheckout } from "@/lib/office-model";
import { VoucherView } from "@/components/booking";
import { GuestBooking } from "@/components/guest-booking";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { tr } = await serverUi();
  return {
    title: tr("Booking voucher · SkiOffice"),
    robots: { index: false, follow: false },
    referrer: "no-referrer" as const,
  };
}

export default async function VoucherPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const school = await repository.read();
  const r = school.reservations.find((r) => r.voucher === token);
  if (!r || isAwaitingCheckout(school, r.id)) notFound();
  const instructor = school.instructors.find(
    (i) => i.id === allocation(school, r) && i.active,
  );
  const requested = [
    ...new Set(
      school.office.notifications
        .filter(
          (n) =>
            n.reservationId === r.id &&
            n.kind === "missing-information" &&
            !n.completedAt &&
            n.status !== "Skipped",
        )
        .flatMap((n) => n.fields ?? []),
    ),
  ];
  const voucher = customerVoucher(school, r);
  return (
    <main className="voucher-page">
      <div className="app-language-page no-print">
        <LanguagePicker />
      </div>
      <VoucherView value={voucher} name={school.settings.name} />
      {active(r) && (
        <GuestBooking
          token={token}
          instructor={instructor?.name}
          requested={requested}
          people={voucher.reservation.participants}
        />
      )}
    </main>
  );
}

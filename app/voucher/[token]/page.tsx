import { notFound } from "next/navigation";
import { repository } from "@/lib/repository";
import { voucher } from "@/lib/rules";
import { VoucherView } from "@/components/booking";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Booking voucher · Piste",
  robots: { index: false, follow: false },
};
export default async function VoucherPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const school = await repository.read();
  const r = school.reservations.find((r) => r.voucher === token);
  if (!r) notFound();
  const value = voucher(school, r);
  value.reservation = { ...r, notes: "", customerId: "" };
  return (
    <main className="voucher-page">
      <VoucherView value={value} name={school.settings.name} />
    </main>
  );
}

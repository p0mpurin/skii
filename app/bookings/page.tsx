import Link from "next/link";
import { CustomerAccess } from "@/components/customer-access";
import { LanguagePicker } from "@/components/app-language";
import { serverUi } from "@/lib/app-language-server";
import { customerEmail, customerPortalEnabled } from "@/lib/customer-auth";
import { bookingContact, clock, formatDay, lessonName } from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { repository } from "@/lib/repository";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function CustomerBookings() {
  const [{ tr, language }, email] = await Promise.all([
    serverUi(),
    customerEmail(),
  ]);
  const school = email ? await repository.read() : null;
  const bookings =
    school?.reservations
      .filter(
        (r) =>
          !isAwaitingCheckout(school, r.id) &&
          bookingContact(school, r)?.email.toLowerCase() === email,
      )
      .toSorted((a, b) => b.date.localeCompare(a.date)) ?? [];
  return (
    <main className="planning-display customer-bookings">
      <header className="page-heading">
        <div>
          <h1>{tr("My bookings")}</h1>
          <p>{tr("Your lessons, vouchers and payment receipts.")}</p>
        </div>
        <div className="heading-actions">
          <LanguagePicker />
          <Link className="button outline" href="/storefront">
            {tr("View lessons")}
          </Link>
        </div>
      </header>
      {!email ? (
        <section className="panel">
          {customerPortalEnabled ? (
            <CustomerAccess />
          ) : (
            <p className="display-empty">
              {tr(
                "Open the voucher from your confirmation email to manage your booking.",
              )}
            </p>
          )}
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {["Lesson", "Date", "Status", "Voucher"].map((label) => (
                      <th key={label}>{tr(label)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {school &&
                    bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{tr(lessonName(school, booking))}</td>
                        <td>
                          {formatDay(booking.date, undefined, language)} ·{" "}
                          {clock(booking.start)}
                        </td>
                        <td>{tr(booking.status)}</td>
                        <td>
                          <Link
                            className="text-link"
                            href={
                              "/voucher/" + encodeURIComponent(booking.voucher)
                            }
                          >
                            {booking.id}
                          </Link>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!bookings.length && (
              <p className="display-empty">
                {tr("No bookings for this email.")}
              </p>
            )}
          </section>
          <div className="customer-signout">
            <CustomerAccess signedIn />
          </div>
        </>
      )}
    </main>
  );
}

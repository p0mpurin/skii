import type { Metadata } from "next";
import { AppLanguageProvider } from "@/components/app-language";
import { appLanguagePreference, serverUi } from "@/lib/app-language-server";
import { GeistSans } from "geist/font/sans";
import "leaflet/dist/leaflet.css";
import "./globals.css";
export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await serverUi();
  return {
    title: tr("SkiOffice · Ski school operations"),
    description: tr("Bookings, planning and payments for modern ski schools."),
  };
}
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const initialLanguage = await appLanguagePreference();
  return (
    <html lang={initialLanguage ?? "en"}>
      <body className={GeistSans.variable}>
        <AppLanguageProvider initialLanguage={initialLanguage}>
          {children}
        </AppLanguageProvider>
      </body>
    </html>
  );
}

import { serverUi } from "@/lib/app-language-server";
import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { getIdentity } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { pilotSchedule } from "@/lib/pilot-model";
import { romeDate } from "@/lib/model";
import { SkiPilot } from "@/components/ski-pilot";
import { SignOut } from "@/components/login";
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export async function generateMetadata() {
  const { tr } = await serverUi();
  return {
    title: tr("Ski Pilot · Instructor workspace"),
    icons: { icon: "/ski-pilot-mark.png", apple: "/ski-pilot-mark.png" },
    robots: { index: false },
  };
}

export default async function InstructorPage() {
  const { tr } = await serverUi();
  const actor = await getIdentity();
  if (actor?.role !== "instructor" || !actor.instructorId)
    redirect("/login?workspace=pilot");
  const s = await repository.read();
  const data = pilotSchedule(
    s,
    actor.instructorId,
    s.demo ? s.settings.demoDate : romeDate(),
  );
  return data ? (
    <SkiPilot initial={data} />
  ) : (
    <main className="voucher-page">
      <h1>{tr("Instructor access is inactive")}</h1>
      <p>{tr("Contact your ski school office.")}</p>
      <SignOut />
    </main>
  );
}

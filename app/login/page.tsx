import { serverUi } from "@/lib/app-language-server";
import { redirect } from "next/navigation";
import { getIdentity } from "@/lib/auth";
import { demoMode, repository } from "@/lib/repository";
import { Login } from "@/components/login";
export async function generateMetadata() {
  const { tr } = await serverUi();
  return {
    title: tr("Sign in · SkiOffice"),
    robots: { index: false },
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const [actor, query] = await Promise.all([getIdentity(), searchParams]);
  const pilot = query.workspace === "pilot";
  if (
    actor &&
    (pilot ? actor.role === "instructor" : actor.role !== "instructor")
  )
    redirect(pilot ? "/instructor" : "/");
  const people = demoMode
    ? (await repository.read()).instructors
        .filter((i) => i.active)
        .map(({ id, name }) => ({ id, name }))
    : [];
  return <Login demo={demoMode} instructors={people} initialPilot={pilot} />;
}

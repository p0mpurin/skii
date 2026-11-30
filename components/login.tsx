"use client";
import { LanguagePicker, useUi } from "@/components/app-language";
import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Compass,
  Info,
  LockKeyhole,
  MapPin,
} from "lucide-react";
import { Button, ErrorText, Field } from "./ui";

export function Login({
  demo,
  instructors,
  initialPilot,
}: {
  demo: boolean;
  instructors: { id: string; name: string }[];
  initialPilot: boolean;
}) {
  const { tr } = useUi();
  const router = useRouter();
  const [pilot, setPilot] = useState(initialPilot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(e.currentTarget);
    const payload = demo
      ? {
          demoRole: pilot ? "instructor" : "owner",
          instructorId: data.get("instructor"),
        }
      : { email: data.get("email"), password: data.get("password") };
    if (demo && !pilot)
      delete (payload as { instructorId?: FormDataEntryValue | null })
        .instructorId;
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      router.replace(result.path);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout" data-workspace={pilot ? "pilot" : "office"}>
      <div className="auth-shell">
        <section className="auth-content" aria-labelledby="auth-title">
          <div className="auth-card">
            <header className="auth-card-header">
              <span
                className={"auth-mark " + (pilot ? "pilot-logo" : "office-logo")}
                aria-hidden="true"
              />
              <LanguagePicker className="auth-language-picker" />
            </header>
            <div className="auth-intro">
              <p className="auth-access">
                <LockKeyhole size={14} aria-hidden /> {tr("Staff access")}
              </p>
              <h1 id="auth-title">{pilot ? "Ski Pilot" : "SkiOffice"}</h1>
              <p className="auth-description">
                {pilot
                  ? tr("Your lessons, meeting points and conversations.")
                  : tr("Manage reservations, instructors and school finances.")}
              </p>
            </div>
            <fieldset className="auth-workspace" disabled={busy}>
              <legend>{tr("Workspace")}</legend>
              <div className="auth-switch">
                <button
                  type="button"
                  aria-pressed={!pilot}
                  onClick={() => {
                    setPilot(false);
                    setError("");
                  }}
                >
                  <Building2 size={18} aria-hidden />
                  {tr("School office")}
                </button>
                <button
                  type="button"
                  aria-pressed={pilot}
                  onClick={() => {
                    setPilot(true);
                    setError("");
                  }}
                >
                  <Compass size={18} aria-hidden />
                  Ski Pilot
                </button>
              </div>
            </fieldset>
            <form onSubmit={submit} className="auth-form">
              {demo ? (
                pilot && (
                  <Field label={tr("Demo instructor")}>
                    <select
                      name="instructor"
                      defaultValue={instructors[0]?.id}
                      required
                    >
                      {instructors.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )
              ) : (
                <>
                  <Field label={tr("Work email")}>
                    <input
                      name="email"
                      required
                      type="email"
                      autoComplete="username"
                    />
                  </Field>
                  <Field label={tr("Password")}>
                    <input
                      name="password"
                      required
                      type="password"
                      autoComplete="current-password"
                    />
                  </Field>
                </>
              )}
              <ErrorText error={error} />
              <Button
                type="submit"
                disabled={busy || (demo && pilot && !instructors.length)}
              >
                {busy
                  ? tr("Signing in…")
                  : demo
                    ? pilot
                      ? tr("Open instructor demo")
                      : tr("Open school demo")
                    : tr("Sign in")}{" "}
                <ArrowRight size={17} aria-hidden />
              </Button>
              {demo && (
                <p className="auth-demo-note">
                  <Info size={15} aria-hidden />
                  {tr("Demo access with fictional school data")}
                </p>
              )}
            </form>
            <footer className="auth-footer">
              <Link href="/storefront">
                {tr("Customer booking site")} <ArrowRight size={15} aria-hidden />
              </Link>
            </footer>
          </div>
        </section>
        <div className="auth-picture">
          <figure className="auth-photo">
            <Image
              src="/ski-instructors.webp"
              alt={tr("Ski instructors in the Dolomites")}
              width={1500}
              height={1124}
              sizes="(max-width: 540px) calc(100vw - 44px), (max-width: 830px) 506px, (max-width: 1240px) 49vw, 630px"
              loading="eager"
            />
            <figcaption>
              <MapPin size={18} aria-hidden />
              <div>
                <strong>Scuola Sci Seceda</strong>
                <p>{tr("Val Gardena · Dolomites")}</p>
              </div>
            </figcaption>
          </figure>
        </div>
      </div>
    </main>
  );
}

export function SignOut() {
  const { tr } = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <Button
        variant="outline"
        size="small"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const response = await fetch("/api/session", { method: "DELETE" });
            if (!response.ok) throw new Error("Sign out failed. Try again.");
            router.replace("/login");
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Sign out failed.");
            setBusy(false);
          }
        }}
      >
        {busy ? tr("Signing out…") : tr("Sign out")}
      </Button>
      <ErrorText error={error} />
    </div>
  );
}

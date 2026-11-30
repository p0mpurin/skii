"use client";
import { LanguagePicker, useUi } from "@/components/app-language";
import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  LockKeyhole,
  MountainSnow,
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
    <main className="auth-layout">
      <div className="auth-shell">
        <div className="auth-picture">
          <figure className="auth-photo">
            <Image
              src="/ski-instructors.webp"
              alt={tr("Ski instructors in the Dolomites")}
              width={1500}
              height={1124}
              sizes="(max-width: 780px) 100vw, 620px"
              loading="eager"
            />
            <figcaption>
              <span className="auth-picture-kicker">
                <MountainSnow size={18} aria-hidden /> SCUOLA SCI SECEDA
              </span>
              <p>{tr("Val Gardena · Dolomites")}</p>
            </figcaption>
          </figure>
        </div>
        <section className="auth-content">
          <div className="auth-card">
            <div className="auth-language">
              <LanguagePicker />
            </div>
            <div
              className={"auth-mark " + (pilot ? "pilot-logo" : "office-logo")}
              aria-hidden="true"
            />
            <h1>{pilot ? "Ski Pilot" : "SkiOffice"}</h1>
            <p>
              {pilot
                ? tr("Your lessons, meeting points and conversations.")
                : tr("Manage reservations, instructors and school finances.")}
            </p>
            <div className="segmented auth-switch">
              <button
                type="button"
                className={!pilot ? "selected" : ""}
                aria-pressed={!pilot}
                onClick={() => {
                  setPilot(false);
                  setError("");
                }}
              >
                {tr("School office")}
              </button>
              <button
                type="button"
                className={pilot ? "selected" : ""}
                aria-pressed={pilot}
                onClick={() => {
                  setPilot(true);
                  setError("");
                }}
              >
                Ski Pilot
              </button>
            </div>
            <form onSubmit={submit} className="stack auth-form">
              {demo ? (
                <>
                  {pilot && (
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
                  )}
                  <div className="notice">
                    <CalendarDays size={16} />{" "}
                    {tr("Demo access with fictional school data")}
                  </div>
                </>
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
                <ArrowRight size={16} />
              </Button>
            </form>
            <div className="auth-footer">
              <Link href="/storefront">{tr("Customer booking site")}</Link>
              <span>
                <LockKeyhole size={13} /> {tr("Staff access")}
              </span>
            </div>
          </div>
        </section>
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

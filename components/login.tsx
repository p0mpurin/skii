"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  LockKeyhole,
  MountainSnow,
  Waypoints,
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
      <div className="auth-picture">
        <div>
          <span className="auth-picture-kicker">
            <MountainSnow size={18} /> SCUOLA SCI SECEDA
          </span>
          <h2>
            Every lesson.
            <br />
            One clear plan.
          </h2>
          <p>Val Gardena · Dolomites</p>
        </div>
      </div>
      <section className="auth-content">
        <div className="auth-card">
          <div className="auth-mark">
            {pilot ? <Waypoints size={28} /> : <MountainSnow size={28} />}
          </div>
          <h1>{pilot ? "Ski Pilot" : "SkiOffice"}</h1>
          <p>
            {pilot
              ? "Your lessons, meeting points and conversations."
              : "Manage reservations, instructors and school finances."}
          </p>
          <div className="segmented auth-switch">
            <button
              type="button"
              className={!pilot ? "selected" : ""}
              onClick={() => {
                setPilot(false);
                setError("");
              }}
            >
              School office
            </button>
            <button
              type="button"
              className={pilot ? "selected" : ""}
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
                  <Field label="Demo instructor">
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
                  <CalendarDays size={16} /> Demo access with fictional school
                  data
                </div>
              </>
            ) : (
              <>
                <Field label="Work email">
                  <input
                    name="email"
                    required
                    type="email"
                    autoComplete="username"
                  />
                </Field>
                <Field label="Password">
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
                ? "Signing in…"
                : demo
                  ? pilot
                    ? "Open instructor demo"
                    : "Open school demo"
                  : "Sign in"}{" "}
              <ArrowRight size={16} />
            </Button>
          </form>
          <div className="auth-footer">
            <Link href="/storefront">Customer booking site</Link>
            <span>
              <LockKeyhole size={13} /> Staff access
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

export function SignOut() {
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
        {busy ? "Signing out…" : "Sign out"}
      </Button>
      <ErrorText error={error} />
    </div>
  );
}

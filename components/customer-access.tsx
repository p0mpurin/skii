"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useUi } from "./app-language";
import { Button, ErrorText, Field } from "./ui";

export function CustomerAccess({ signedIn }: { signedIn?: boolean }) {
  const { tr } = useUi();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/customer/session", {
        method: signedIn ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: signedIn
          ? undefined
          : JSON.stringify({
              email,
              token: sent ? String(form.get("token")) : undefined,
            }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (signedIn || data.signedIn) router.refresh();
      else setSent(true);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Customer sign-in is unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={signedIn ? "stack" : "dialog-form stack"}
      onSubmit={submit}
    >
      {!signedIn && (
        <>
          <Field label={tr("Booking email")}>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              readOnly={sent}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {sent && (
            <>
              <p role="status">
                {tr(
                  "If this email is linked to a booking, check your inbox for a verification code.",
                )}
              </p>
              <Field label={tr("Verification code")}>
                <input
                  name="token"
                  required
                  pattern="[0-9]{6,10}"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                />
              </Field>
            </>
          )}
        </>
      )}
      <ErrorText error={error} />
      <div className="heading-actions">
        <Button type="submit" disabled={busy}>
          {tr(
            signedIn ? "Sign out" : sent ? "Verify email" : "Email me a code",
          )}
        </Button>
        {!signedIn && sent && (
          <Button
            variant="ghost"
            onClick={() => {
              setSent(false);
              setError("");
            }}
          >
            {tr("Change email")}
          </Button>
        )}
      </div>
    </form>
  );
}

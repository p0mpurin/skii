"use client";
import { useUi } from "@/components/app-language";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "./ui";
export function CheckoutPending({
  token,
  canCancel,
}: {
  token: string;
  canCancel: boolean;
}) {
  const { tr } = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (canCancel) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [router, canCancel]);
  return (
    <div className="checkout-pending-actions">
      <Button
        variant="outline"
        onClick={() =>
          location.replace("/checkout-return/" + encodeURIComponent(token))
        }
      >
        {tr("Check payment status")}
      </Button>
      {canCancel && (
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const response = await fetch("/api/stripe/cancel", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token }),
              });
              if (!response.ok) throw new Error((await response.json()).error);
              router.refresh();
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Unable to close checkout.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {tr("Release held lesson")}
        </Button>
      )}
      <ErrorText error={error} />
    </div>
  );
}

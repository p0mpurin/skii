import "server-only";
import { repository } from "./repository";
import { buildNotification } from "./communications";
import { publicOrigin } from "./http";
import type { Notification } from "./office-model";

const emailKey = process.env.RESEND_API_KEY;
const sender = process.env.SKIOFFICE_EMAIL_FROM;
export async function dispatchNotifications(allowDemo = false) {
  const origin = publicOrigin();
  const snapshot = await repository.read();
  if (snapshot.demo ? !allowDemo : !origin || !emailKey || !sender)
    return { processed: 0, configured: false };
  const effectiveOrigin = origin ?? "http://localhost:3000";
  const now = Date.now();
  const claims = await repository.transact((s) => {
    const chosen = s.office.notifications
      .filter(
        (n) =>
          (n.status === "Queued" ||
            (n.status === "Sending" && (n.leaseUntil ?? 0) <= now)) &&
          n.attempt < 5 &&
          (!n.retryAt || Date.parse(n.retryAt) <= now) &&
          ((allowDemo && s.demo && n.kind === "reminder") ||
            Date.parse(n.dueAt) <= now),
      )
      .slice(0, 8);
    return chosen.map((n) => {
      n.status = "Sending";
      n.leaseUntil = now + 120000;
      n.attempt++;
      return {
        id: n.id,
        attempt: n.attempt,
        message: buildNotification(s, n, effectiveOrigin),
      };
    });
  });
  await Promise.all(
    claims.map(async (claim) => {
      let status: Notification["status"] = claim.message
        ? "Simulated"
        : "Skipped";
      let deliveryId: string | undefined;
      if (claim.message && !snapshot.demo) {
        try {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + emailKey,
              "Idempotency-Key": "skioffice-" + claim.id,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: sender,
              to: [claim.message.to],
              subject: claim.message.subject,
              text: claim.message.text,
            }),
            signal: AbortSignal.timeout(10000),
            cache: "no-store",
          });
          if (!response.ok) throw new Error("Email could not be delivered.");
          deliveryId = (await response.json()).id;
          status = "Sent";
        } catch {
          status = claim.attempt >= 5 ? "Failed" : "Queued";
        }
      }
      await repository.transact((s) => {
        const n = s.office.notifications.find((n) => n.id === claim.id);
        if (!n || n.attempt !== claim.attempt || n.status !== "Sending") return;
        n.status = status;
        n.deliveryId = deliveryId;
        delete n.leaseUntil;
        if (status === "Queued")
          n.retryAt = new Date(
            Date.now() + 60000 * 2 ** claim.attempt,
          ).toISOString();
      });
    }),
  );
  return { processed: claims.length, configured: true };
}

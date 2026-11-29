import { z } from "zod";
import { getIdentity } from "@/lib/auth";
import { failure, json, sameOrigin } from "@/lib/http";
import {
  active,
  bookingContact,
  paymentInfo,
  privateSessions,
  type Snapshot,
} from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { repository } from "@/lib/repository";
import { requireRule, validDate } from "@/lib/rules";

export const maxDuration = 30;

const campaign = z.object({
  id: z.uuid(),
  date: z.string().refine(validDate),
  locationId: z.string().max(90),
  message: z.string().trim().min(1).max(240),
  confirmedCount: z.number().int().min(1).max(50).optional(),
});

function recipients(school: Snapshot, date: string, locationId: string) {
  return [
    ...new Set(
      school.reservations.flatMap((r) => {
        if (
          !active(r) ||
          !r.smsOptIn ||
          isAwaitingCheckout(school, r.id) ||
          paymentInfo(school, r).paid < r.total ||
          (locationId && r.locationId !== locationId)
        )
          return [];
        const sessions = r.courseId
          ? (school.courses.find((c) => c.id === r.courseId)?.sessions ?? [])
          : privateSessions(r);
        if (!sessions.some((item) => item.date === date)) return [];
        const phone =
          bookingContact(school, r)?.phone.replace(/[\s()-]/g, "") ?? "";
        return /^\+[1-9][0-9]{7,14}$/.test(phone) ? [phone] : [];
      }),
    ),
  ];
}

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return json({ error: "Request origin is not allowed." }, 403);
  if ((await getIdentity())?.role !== "owner")
    return json({ error: "Owner access is required." }, 403);
  try {
    const parsed = campaign.safeParse(await request.json());
    if (!parsed.success)
      return json(
        { error: "Choose a date and enter a short booking update." },
        400,
      );
    const { id, date, locationId, message, confirmedCount } = parsed.data;
    const school = await repository.read();
    const account = process.env.TWILIO_ACCOUNT_SID;
    const secret = process.env.TWILIO_AUTH_TOKEN;
    const service = process.env.TWILIO_MESSAGING_SERVICE_SID;
    if (!confirmedCount)
      return json({
        count: recipients(school, date, locationId).length,
        demo: school.demo,
        configured: !!(account && secret && service),
      });
    requireRule(
      school.demo || (account && secret && service),
      "Configure the school’s SMS provider first.",
    );
    const claim = await repository.transact((s) => {
      const rows = (s.office.smsBroadcasts ??= []);
      const existing = rows.find((item) => item.id === id);
      if (existing) return { row: existing };
      const phones = recipients(s, date, locationId);
      requireRule(
        phones.length === confirmedCount,
        "The recipient count changed. Preview the broadcast again.",
      );
      const row = {
        id,
        date,
        locationId,
        at: new Date().toISOString(),
        count: phones.length,
      };
      rows.unshift(row);
      return { row, phones, sender: s.settings.name };
    });
    if (!claim.phones) return json({ ...claim.row, demo: school.demo });
    const delivered = school.demo
      ? claim.phones.map(() => true)
      : await Promise.all(
          claim.phones.map(async (phone) => {
            try {
              const response = await fetch(
                "https://api.twilio.com/2010-04-01/Accounts/" +
                  encodeURIComponent(account!) +
                  "/Messages.json",
                {
                  method: "POST",
                  headers: {
                    Authorization:
                      "Basic " +
                      Buffer.from(account + ":" + secret).toString("base64"),
                  },
                  body: new URLSearchParams({
                    To: phone,
                    MessagingServiceSid: service!,
                    Body: claim.sender + ": " + message,
                  }),
                  signal: AbortSignal.timeout(10000),
                },
              );
              return response.ok;
            } catch {
              return false;
            }
          }),
        );
    const sent = delivered.filter(Boolean).length;
    const failed = delivered.length - sent;
    await repository.transact((s) => {
      const row = s.office.smsBroadcasts?.find((item) => item.id === id);
      if (row) Object.assign(row, { sent, failed });
    });
    return json({ demo: school.demo, sent, failed, count: delivered.length });
  } catch (error) {
    return failure(error);
  }
}

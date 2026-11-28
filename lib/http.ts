import { NextResponse } from "next/server";
import { RuleError } from "./rules";

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return (
      new URL(origin).host ===
      (req.headers.get("x-forwarded-host") ??
        req.headers.get("host") ??
        new URL(req.url).host)
    );
  } catch {
    return false;
  }
}
export function failure(error: unknown) {
  if (error instanceof RuleError) return json({ error: error.message }, 409);
  if (error instanceof SyntaxError)
    return json({ error: "Invalid request body." }, 400);
  console.error(
    "SkiOffice request failed",
    error instanceof Error ? error.name : "Unknown error",
  );
  return json(
    {
      error: "The school service is temporarily unavailable. Please try again.",
    },
    503,
  );
}
export function publicOrigin() {
  const raw = process.env.SKIOFFICE_PUBLIC_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname))
    )
      return url.origin;
  } catch {
    /* invalid configuration */
  }
  return null;
}

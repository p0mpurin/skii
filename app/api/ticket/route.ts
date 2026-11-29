import { code128 } from "@bwip-js/node";

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  if (!/^(?:SO|PS)-[0-9]{1,10}$/.test(code))
    return new Response(null, { status: 404 });
  const png = await code128({
    bcid: "code128",
    text: code,
    scale: 3,
    height: 8,
    paddingwidth: 12,
    backgroundcolor: "FFFFFF",
  });
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

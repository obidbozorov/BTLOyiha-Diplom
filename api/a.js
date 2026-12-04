// GET /a/<raqam>.pdf  (vercel.json orqali /api/a?file=<raqam>.pdf ga yo'naltiriladi)
// Vercel Blob'dagi diplom PDF faylini sayt domeni orqali beradi.
import { get } from "@vercel/blob";
import { pdfDir, ACCESS_ORDER } from "./_lib.js";

const headers = (extra = {}) => ({ "access-control-allow-origin": "*", ...extra });

export async function GET(request) {
  const file = decodeURIComponent(new URL(request.url).searchParams.get("file") || "");
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}\.pdf$/i.test(file))
    return new Response("Noto'g'ri fayl nomi", { status: 400, headers: headers() });

  const pathname = `${pdfDir()}/${file.slice(0, -4).toUpperCase()}.pdf`;
  for (const access of ACCESS_ORDER) {
    try {
      const r = await get(pathname, { access });
      if (r?.statusCode === 200) {
        return new Response(r.stream, {
          headers: headers({
            "content-type": "application/pdf",
            "content-length": String(r.blob.size),
            "content-disposition": `inline; filename="${file}"`,
            "cache-control": "public, max-age=300",
            etag: r.blob.etag,
          }),
        });
      }
    } catch {
      /* keyingi access turi */
    }
  }
  return new Response("Diplom fayli topilmadi", { status: 404, headers: headers({ "content-type": "text/plain; charset=utf-8" }) });
}

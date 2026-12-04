// GET /a/<kontrakt>/<raqam>.pdf  → /api/a?c=<kontrakt>&file=<raqam>.pdf  (vercel.json)
// GET /a/<raqam>.pdf             → /api/a?file=<raqam>.pdf                (eski havolalar)
// Vercel Blob'dagi diplom PDF faylini sayt domeni orqali beradi.
import { get } from "@vercel/blob";
import { pdfDir, ACCESS_ORDER } from "./_lib.js";

const headers = (extra = {}) => ({ "access-control-allow-origin": "*", ...extra });

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const file = decodeURIComponent(params.get("file") || "");
  const c = (params.get("c") || "").toLowerCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}\.pdf$/i.test(file) || (c && !/^0x[0-9a-f]{40}$/.test(c)))
    return new Response("Noto'g'ri fayl nomi", { status: 400, headers: headers() });

  const pathname = `${pdfDir()}/${c ? c + "/" : ""}${file.slice(0, -4).toUpperCase()}.pdf`;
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

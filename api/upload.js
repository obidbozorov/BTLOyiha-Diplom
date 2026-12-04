// POST /api/upload?n=<diplom raqami>
// Diplom PDF faylini Vercel Blob'ga <pdfPath>/<raqam>.pdf nomi bilan saqlaydi.
// Faqat kontrakt egasi (universitet akkaunti) imzolagan so'rov qabul qilinadi.
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { ethers } from "ethers";
import {
  CONFIG, normalizeNumber, isValidNumber, pdfDir, readContract, httpError, json, ACCESS_ORDER,
} from "./_lib.js";

const MAX_BYTES = 4 * 1024 * 1024; // Vercel funksiyasi so'rov hajmi chegarasi ~4.5 MB
const MAX_AGE_MS = 10 * 60 * 1000;

export async function POST(request) {
  try {
    // Token (BLOB_READ_WRITE_TOKEN) yoki OIDC orqali ulanish (BLOB_STORE_ID) — ikkalasi ham ishlaydi
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
      throw httpError(500, "Vercel Blob ulanmagan: Vercel → Storage → Blob store yarating va loyihaga ulang, so'ng Redeploy qiling.");

    const num = normalizeNumber(new URL(request.url).searchParams.get("n"));
    if (!isValidNumber(num)) throw httpError(400, "Diplom raqami noto'g'ri.");
    const pathname = `${pdfDir()}/${num}.pdf`;

    const body = Buffer.from(await request.arrayBuffer());
    if (!body.length) throw httpError(400, "Fayl bo'sh.");
    if (body.length > MAX_BYTES) throw httpError(413, "Fayl 4 MB dan katta.");
    if (body.subarray(0, 5).toString("latin1") !== "%PDF-") throw httpError(400, "Fayl PDF emas.");
    const sha256 = "0x" + createHash("sha256").update(body).digest("hex");

    // Imzolangan xabar: fayl yo'li, xeshi va vaqti
    const message = Buffer.from(request.headers.get("x-diplom-message") || "", "base64").toString("utf8");
    const signature = request.headers.get("x-diplom-signature") || "";
    const fields = Object.fromEntries(
      message.split("\n").map((l) => l.split(/:\s(.*)/s).slice(0, 2)).filter((p) => p.length === 2)
    );
    if (fields["Fayl"] !== pathname) throw httpError(400, "Imzodagi fayl nomi mos emas.");
    if ((fields["SHA-256"] || "").toLowerCase() !== sha256) throw httpError(400, "Imzodagi xesh fayl bilan mos emas.");
    const t = Date.parse(fields["Vaqt"] || "");
    if (!t || Math.abs(Date.now() - t) > MAX_AGE_MS) throw httpError(400, "Imzo muddati o'tgan. Qayta urinib ko'ring.");

    let signer;
    try {
      signer = ethers.verifyMessage(message, signature);
    } catch {
      throw httpError(401, "Imzo noto'g'ri.");
    }

    const contract = await readContract();
    const owner = await contract.owner();
    if (signer.toLowerCase() !== owner.toLowerCase())
      throw httpError(403, "Faqat universitet akkaunti (kontrakt egasi) PDF yuklay oladi.");

    // Tarmoqqa kiritilgan diplom faylini almashtirib bo'lmaydi
    const [, exists] = await contract.getDiploma(ethers.keccak256(ethers.toUtf8Bytes(num)));
    if (exists) throw httpError(409, "Bu diplom allaqachon tarmoqqa kiritilgan, faylini almashtirib bo'lmaydi.");

    let lastErr;
    for (const access of ACCESS_ORDER) {
      try {
        await put(pathname, body, {
          access,
          contentType: "application/pdf",
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: 60,
        });
        const base = (CONFIG.siteUrl || new URL(request.url).origin).replace(/\/+$/, "");
        return json(200, { ok: true, url: `${base}/${pathname}`, pathname, sha256, size: body.length });
      } catch (e) {
        lastErr = e;
      }
    }
    throw httpError(500, "Blob'ga yozib bo'lmadi: " + (lastErr?.message || lastErr));
  } catch (e) {
    return json(e.status || 500, { ok: false, error: e.message });
  }
}

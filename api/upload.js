// POST /api/upload?c=<kontrakt>&n=<diplom raqami>
// Diplom PDF faylini Vercel Blob'ga <pdfPath>/<kontrakt>/<raqam>.pdf nomi bilan saqlaydi.
// Faqat ro'yxatdan o'tgan universitet kontraktining egasi imzolagan so'rov qabul qilinadi.
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { ethers } from "ethers";
import {
  CONFIG, normalizeNumber, isValidNumber, pdfDir, readContract, findUniversity, blobConfigured,
  parseMessage, checkFresh, recoverSigner, httpError, json, ACCESS_ORDER,
} from "./_lib.js";

const MAX_BYTES = 4 * 1024 * 1024; // Vercel funksiyasi so'rov hajmi chegarasi ~4.5 MB

export async function POST(request) {
  try {
    if (!blobConfigured())
      throw httpError(500, "Vercel Blob ulanmagan: Vercel → Storage → Blob store yarating va loyihaga ulang, so'ng Redeploy qiling.");

    const params = new URL(request.url).searchParams;
    const num = normalizeNumber(params.get("n"));
    if (!isValidNumber(num)) throw httpError(400, "Diplom raqami noto'g'ri.");
    const cParam = params.get("c") || "";
    if (!ethers.isAddress(cParam)) throw httpError(400, "Kontrakt manzili ko'rsatilmagan.");
    const contractAddress = ethers.getAddress(cParam);
    const pathname = `${pdfDir()}/${contractAddress.toLowerCase()}/${num}.pdf`;

    const body = Buffer.from(await request.arrayBuffer());
    if (!body.length) throw httpError(400, "Fayl bo'sh.");
    if (body.length > MAX_BYTES) throw httpError(413, "Fayl 4 MB dan katta.");
    if (body.subarray(0, 5).toString("latin1") !== "%PDF-") throw httpError(400, "Fayl PDF emas.");
    const sha256 = "0x" + createHash("sha256").update(body).digest("hex");

    // Imzolangan xabar: fayl yo'li, xeshi va vaqti
    const message = Buffer.from(request.headers.get("x-diplom-message") || "", "base64").toString("utf8");
    const signature = request.headers.get("x-diplom-signature") || "";
    const fields = parseMessage(message);
    if (fields["Fayl"] !== pathname) throw httpError(400, "Imzodagi fayl nomi mos emas.");
    if ((fields["SHA-256"] || "").toLowerCase() !== sha256) throw httpError(400, "Imzodagi xesh fayl bilan mos emas.");
    checkFresh(fields["Vaqt"]);
    const signer = recoverSigner(message, signature);

    const uni = await findUniversity(contractAddress);
    if (!uni) throw httpError(403, "Bu kontrakt ro'yxatdan o'tgan universitetlar orasida yo'q.");
    const contract = await readContract(contractAddress);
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

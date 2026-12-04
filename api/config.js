// GET  /api/config  — faol kontrakt manzili (sayt sahifalari shu yerdan oladi)
// POST /api/config  — yangi kontraktni saytga ulash (imzolangan so'rov)
//
// Kim ulay oladi:
//   1) ADMIN_ADDRESS muhit o'zgaruvchisi bo'lsa — faqat o'sha akkaunt;
//   2) aks holda, reyestrda kontrakt bo'lsa — faqat o'sha kontraktning hozirgi egasi;
//   3) reyestr bo'sh bo'lsa (birinchi o'rnatish) — kontraktning o'z egasi.
// Ulanayotgan kontraktning egasi imzolagan akkaunt bo'lishi shart.
import { ethers } from "ethers";
import {
  activeContract, readRegistry, writeRegistry, fixedAddress, readContract, getProvider,
  parseMessage, checkFresh, recoverSigner, httpError, json,
} from "./_lib.js";

export async function GET() {
  try {
    const a = await activeContract();
    return json(200, {
      ok: true,
      contractAddress: a?.address || "",
      deployBlock: a?.deployBlock || 0,
      source: a?.source || "",
      updatedAt: a?.updatedAt || null,
    });
  } catch (e) {
    return json(e.status || 500, { ok: false, error: e.message });
  }
}

export async function POST(request) {
  try {
    if (fixedAddress())
      throw httpError(409, "Kontrakt manzili public/js/config.js yoki CONTRACT_ADDRESS da qat'iy yozilgan. Uni bo'shating yoki o'sha yerda o'zgartiring.");

    const { message, signature } = await request.json().catch(() => ({}));
    const f = parseMessage(message);
    if (!String(message).startsWith("Diplom reyestri: kontraktni saytga ulash")) throw httpError(400, "Xabar formati noto'g'ri.");
    checkFresh(f["Vaqt"]);
    if (!ethers.isAddress(f["Kontrakt"] || "")) throw httpError(400, "Kontrakt manzili noto'g'ri.");
    const address = ethers.getAddress(f["Kontrakt"]);
    const deployBlock = Math.max(0, parseInt(f["Blok"] || "0", 10) || 0);
    const signer = recoverSigner(message, signature);

    // Ruxsatni tekshirish
    const admin = (process.env.ADMIN_ADDRESS || "").trim();
    const current = await readRegistry();
    if (admin) {
      if (signer.toLowerCase() !== admin.toLowerCase()) throw httpError(403, "Faqat administrator akkaunti kontraktni almashtira oladi.");
    } else if (current?.contractAddress) {
      let currentOwner = "";
      try { currentOwner = await (await readContract(current.contractAddress)).owner(); } catch { /* eski kontrakt o'qilmadi */ }
      if (currentOwner && signer.toLowerCase() !== currentOwner.toLowerCase())
        throw httpError(403, "Kontraktni faqat joriy kontrakt egasi (universitet akkaunti) almashtira oladi.");
    }

    // Yangi kontraktni tekshirish
    const provider = await getProvider();
    if ((await provider.getCode(address)) === "0x") throw httpError(400, "Bu manzilda Sepolia'da kontrakt yo'q.");
    const c = await readContract(address);
    let owner, name;
    try { [owner, name] = await Promise.all([c.owner(), c.universityName()]); }
    catch { throw httpError(400, "Bu manzildagi kontrakt diplom reyestri emas."); }
    if (owner.toLowerCase() !== signer.toLowerCase()) throw httpError(403, "Faqat kontraktning o'z egasi uni saytga ulay oladi.");
    try { await c.getDiplomas(0, 1); }
    catch { throw httpError(400, "Bu kontrakt eski versiya. Yangi kontrakt chiqaring."); }

    const data = {
      contractAddress: address,
      deployBlock,
      universityName: name,
      owner,
      previous: current?.contractAddress || null,
      updatedAt: new Date().toISOString(),
    };
    await writeRegistry(data);
    return json(200, { ok: true, ...data });
  } catch (e) {
    return json(e.status || 500, { ok: false, error: e.message });
  }
}

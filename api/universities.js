// GET  /api/universities — ro'yxatdan o'tgan universitetlar (blokcheyndagi joriy ma'lumotlar bilan)
// POST /api/universities — universitet kontraktini ro'yxatga olish (imzolangan so'rov)
//
// Qoidalar:
//  * kontraktni faqat uning egasi (universitet akkaunti) ro'yxatga oladi;
//  * kontrakt joriy versiyada bo'lishi kerak;
//  * boshqa egaga tegishli faol universitet bilan bir xil nom taqiqlanadi (soxta nusxalardan himoya);
//  * istalgan akkaunt universitet ocha oladi (bir nechta ham);
//  * "Almashtiradi: 0x…" berilsa, egasining o'sha eski kontrakti arxivga o'tadi (eski havolalar ishlashda davom etadi).
import { ethers } from "ethers";
import {
  getUniversities, readStoredList, writeStoredList, readContract, getProvider,
  parseMessage, checkFresh, recoverSigner, httpError, json,
} from "./_lib.js";

const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

export async function GET() {
  try {
    const list = await getUniversities();
    const enriched = await Promise.all(list.map(async (u) => {
      try {
        const c = await readContract(u.contractAddress);
        const [universityName, owner, total] = await Promise.all([c.universityName(), c.owner(), c.totalDiplomas()]);
        return { ...u, universityName, owner, totalDiplomas: Number(total) };
      } catch {
        return { ...u, totalDiplomas: null, unreachable: true };
      }
    }));
    return new Response(JSON.stringify({ ok: true, universities: enriched }), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=20" },
    });
  } catch (e) {
    return json(e.status || 500, { ok: false, error: e.message });
  }
}

export async function POST(request) {
  try {
    const { message, signature } = await request.json().catch(() => ({}));
    if (!String(message).startsWith("Diplom reyestri: universitetni ro'yxatga olish")) throw httpError(400, "Xabar formati noto'g'ri.");
    const f = parseMessage(message);
    checkFresh(f["Vaqt"]);
    if (!ethers.isAddress(f["Kontrakt"] || "")) throw httpError(400, "Kontrakt manzili noto'g'ri.");
    const address = ethers.getAddress(f["Kontrakt"]);
    const deployBlock = Math.max(0, parseInt(f["Blok"] || "0", 10) || 0);
    const signer = recoverSigner(message, signature);

    // Kontraktni tekshirish
    const provider = await getProvider();
    if ((await provider.getCode(address)) === "0x") throw httpError(400, "Bu manzilda Sepolia'da kontrakt yo'q.");
    const c = await readContract(address);
    let owner, name;
    try { [owner, name] = await Promise.all([c.owner(), c.universityName()]); }
    catch { throw httpError(400, "Bu manzildagi kontrakt diplom reyestri emas."); }
    if (owner.toLowerCase() !== signer.toLowerCase()) throw httpError(403, "Kontraktni faqat uning egasi (universitet akkaunti) ro'yxatga ola oladi.");
    try { await c.getDiplomas(0, 1); }
    catch { throw httpError(400, "Bu kontrakt eski versiya. Yangi kontrakt chiqaring."); }

    // Bir xil nomli boshqa universitet bormi
    const all = await getUniversities();
    for (const u of all) {
      if (u.archived || u.contractAddress.toLowerCase() === address.toLowerCase()) continue;
      let uOwner = u.owner, uName = u.universityName;
      try { const uc = await readContract(u.contractAddress); [uOwner, uName] = await Promise.all([uc.owner(), uc.universityName()]); } catch { /* saqlanganidan foydalanamiz */ }
      if (norm(uName) === norm(name) && String(uOwner).toLowerCase() !== signer.toLowerCase())
        throw httpError(409, `«${name}» nomli universitet boshqa akkaunt tomonidan allaqachon ro'yxatdan o'tgan.`);
    }

    // "Almashtiradi: 0x…" ko'rsatilgan bo'lsa — o'sha (shu egaga tegishli) kontrakt arxivga o'tadi.
    // Ko'rsatilmasa — bu yangi, alohida universitet (bir akkaunt bir nechta universitet ocha oladi).
    const replaces = ethers.isAddress(f["Almashtiradi"] || "") ? f["Almashtiradi"].toLowerCase() : "";
    if (replaces) {
      let rOwner = "";
      try { rOwner = await (await readContract(replaces)).owner(); } catch { /* o'qilmadi */ }
      if (rOwner.toLowerCase() !== signer.toLowerCase()) throw httpError(403, "Almashtirilayotgan kontrakt sizga tegishli emas.");
    }
    const stored = await readStoredList();
    const now = new Date().toISOString();
    const next = stored.map((u) =>
      replaces && u.contractAddress.toLowerCase() === replaces && u.contractAddress.toLowerCase() !== address.toLowerCase()
        ? { ...u, archived: true, replacedBy: address, archivedAt: now }
        : u
    );
    const i = next.findIndex((u) => u.contractAddress.toLowerCase() === address.toLowerCase());
    const entry = { contractAddress: address, universityName: name, owner, deployBlock, addedAt: i >= 0 ? next[i].addedAt : now, updatedAt: now, archived: false };
    if (i >= 0) next[i] = { ...next[i], ...entry, replacedBy: undefined, archivedAt: undefined };
    else next.push(entry);
    await writeStoredList(next);
    return json(200, { ok: true, university: entry });
  } catch (e) {
    return json(e.status || 500, { ok: false, error: e.message });
  }
}

# Diplom reyestri (Ethereum Sepolia)

Universitet diplomlarini **Sepolia** test tarmog'idagi aqlli kontraktga kiritish va istalgan kishi ularni **havola** yoki **QR kod** orqali tekshirishi uchun dastur.
Sayt: <https://btloyiha-diplom.vercel.app>

- **Kiritish** — faqat bitta akkaunt (kontraktni joylagan universitet akkaunti, `owner`) MetaMask orqali diplom kiritadi yoki bekor qiladi.
- **Diplom yasash** — kiritilgan ma'lumotlar asosida QR kodli A4 PDF diplom yasaladi.
- **PDF havolasi** — PDF sayt ichida `https://btloyiha-diplom.vercel.app/a/<raqam>.pdf` manzilida saqlanadi. Bu havola va faylning SHA-256 xeshi tarmoqqa yoziladi.
- **Tekshirish** — MetaMask va ro'yxatdan o'tish shart emas; ma'lumot ochiq RPC orqali to'g'ridan-to'g'ri blokcheyndan o'qiladi. Havoladagi PDF xeshi avtomatik solishtiriladi.
- **Qidiruv** — diplom raqami (to'liq yoki qismi) yoki F.I.Sh. bo'yicha.
- **Blok** — diplom yozilgan Sepolia bloki: raqami, xeshi, vaqti, tasdiqlar soni, tranzaksiya va Etherscan havolalari.

## Tuzilma

```text
contracts/DiplomaRegistry.sol   Aqlli kontrakt
scripts/build.mjs               Kompilyatsiya + kutubxonalarni public/vendor ga ko'chirish
api/upload.js                   POST /api/upload — PDF ni Vercel Blob'ga yuklash (faqat owner imzosi bilan)
api/a.js                        GET  /a/<raqam>.pdf — PDF ni sayt domeni orqali berish
public/                         Statik sayt
  index.html                    Bosh sahifa: qidiruv
  verify.html                   Tekshirish: /verify?id=0x…  yoki  /d/0x…
  admin.html, js/admin.js       Universitet paneli
  js/config.js                  SOZLAMALAR: kontrakt manzili, sayt, yo'nalishlar, raqam shabloni
  js/common.js                  Umumiy funksiyalar (RPC, MetaMask, QR, xesh, qidiruv)
  js/diploma.js                 Diplom blankasini chizish va PDF yasash
vercel.json                     Vercel sozlamalari
```

## Kontrakt

| Funksiya | Kim | Vazifasi |
| --- | --- | --- |
| `issueDiploma(name, degree, specialty, number, year, pdfHash, pdfURI)` | owner | Diplom kiritish (blok raqami ham saqlanadi) |
| `setDocumentURI(id, uri)` | owner | PDF havolasini yangilash |
| `revokeDiploma(id, reason)` | owner | Diplomni bekor qilish |
| `getDiploma(id)` | hamma | Diplom ma'lumoti va mavjudligi |
| `getDiplomas(offset, limit)` | hamma | Ro'yxatni sahifalab olish (qidiruv uchun) |
| `computeId(number)` | hamma | `id = keccak256(diplom raqami)` |
| `transferOwnership(addr)` | owner | Universitet akkauntini almashtirish |

Diplom raqami: `<B|M|D>-<yil>-<000001>` shaklida avtomatik taklif qilinadi (darajaga ko'ra), uni qo'lda o'zgartirish mumkin. Ruxsat etilgan belgilar: harf, raqam, `-`, `_`, `.`.

## Ishga tushirish

### 1. Tayyorgarlik

- Brauzerga [MetaMask](https://metamask.io) o'rnating, universitet uchun alohida akkaunt yarating.
- Sepolia test ETH oling (Google Cloud Web3, Alchemy yoki Infura Sepolia faucet).

### 2. Vercel Blob (PDF fayllar uchun)

Vercel → loyiha → **Storage** → **Create** → **Blob** → loyihaga ulang (**Connect**).
`BLOB_READ_WRITE_TOKEN` o'zgaruvchisi avtomatik qo'shiladi. Keyin **Redeploy** qiling.

### 3. Kirish va kontrakt chiqarish (bir marta)

1. `https://btloyiha-diplom.vercel.app/admin` → **MetaMask orqali kirish**.
2. Reyestr hali yo'q bo'lsa, panel **Yangi kontrakt chiqarish** bo'limini ochadi: universitet nomi → **Kontrakt chiqarish**.
   1. MetaMask'da tranzaksiyani tasdiqlang (kontrakt joylanadi);
   2. MetaMask'da xabarni imzolang (bepul) — kontrakt **saytga avtomatik ulanadi** (manzil Vercel Blob'dagi `system/contract.json` da saqlanadi).
3. Tayyor: hech qanday faylni tahrirlash yoki qayta deploy qilish kerak emas.

Kontraktni keyin almashtirish (panel → **Kontraktni boshqarish**) faqat joriy kontrakt egasiga ruxsat etilgan.
Ixtiyoriy: Vercel'da `ADMIN_ADDRESS` muhit o'zgaruvchisi berilsa, kontraktni faqat shu akkaunt ulay oladi.
`public/js/config.js` dagi `contractAddress` to'ldirilsa, u ustuvor bo'ladi (server reyestri ishlatilmaydi).

### 4. Vercel'ga joylash

Application Preset: **Other**. Qolgan sozlamalar `vercel.json` dan olinadi (Build: `npm run build`, Output: `public`, `api/` — server funksiyalari).

```bash
npm install
npm run build
vercel --prod
```

Lokal sinov: `npm run dev` (`vercel dev` — server funksiyalari bilan) yoki `npm run static` (faqat statik sahifalar, PDF yuklashsiz).

### 5. Foydalanish

- **Universitet:** `/admin` → yo'nalishni ro'yxatdan tanlang → diplom raqami avtomatik taklif qilinadi (↻ — yangisini olish) → **Yasash va tarmoqqa kiritish**:
  1. PDF diplom yasaladi va xeshi hisoblanadi;
  2. MetaMask'da xabar imzolanadi (bepul) → PDF `/a/<raqam>.pdf` ga yuklanadi;
  3. MetaMask'da tranzaksiya tasdiqlanadi → ma'lumot, xesh va PDF havolasi tarmoqqa yoziladi.
- **Tekshiruvchi:** QR ni skanerlaydi yoki bosh sahifada raqam/F.I.Sh. bo'yicha qidiradi → «Diplom haqiqiy» / «Bekor qilingan» / «Topilmadi», PDF havolasi, blok ma'lumotlari.

## Xavfsizlik

- PDF yuklashni faqat kontrakt egasi qila oladi: server imzoni tekshiradi, egani tarmoqdan o'qiydi, fayl xeshi va 10 daqiqalik muddatni solishtiradi.
- Tarmoqqa kiritilgan diplomning PDF faylini almashtirib bo'lmaydi (server rad etadi). Fayl baribir o'zgartirilsa, tekshirish sahifasi xesh mos kelmasligini ko'rsatadi.
- Blokcheyndagi ma'lumot **ochiq va o'chirilmaydi**. Real loyihada shaxsiy ma'lumotlarni himoya qilish qonunchiligini hisobga oling.
- Universitet akkauntining maxfiy kaliti hech qachon kodga yozilmaydi — hamma narsa MetaMask orqali imzolanadi.

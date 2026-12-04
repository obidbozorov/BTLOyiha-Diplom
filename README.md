# Diplom reyestri (Ethereum Sepolia)

Universitet diplomlarini **Sepolia** test tarmog'idagi aqlli kontraktga kiritish va istalgan kishi ularni **havola** yoki **QR kod** orqali tekshirishi uchun dastur.

- **Kiritish** — faqat bitta akkaunt (kontraktni joylagan universitet akkaunti, `owner`) MetaMask orqali diplom kiritadi yoki bekor qiladi.
- **Tekshirish** — MetaMask va ro'yxatdan o'tish shart emas; ma'lumot ochiq RPC orqali to'g'ridan-to'g'ri blokcheyndan o'qiladi.
- **PDF solishtirish** — diplom PDF faylining SHA-256 xeshi tarmoqqa yoziladi. Tekshiruvchi qo'lidagi faylni tanlab, u asl hujjatning o'zi ekanini bilib oladi (fayl hech qayerga yuborilmaydi).

## Tuzilma

```
contracts/DiplomaRegistry.sol   Aqlli kontrakt
scripts/build.mjs               Kompilyatsiya + kutubxonalarni public/vendor ga ko'chirish
public/                         Vercel'ga chiqadigan statik sayt
  index.html                    Bosh sahifa (raqam bo'yicha qidirish)
  verify.html                   Tekshirish sahifasi: /verify?id=0x…  yoki  /d/0x…
  admin.html, js/admin.js       Universitet paneli: kontraktni joylash, kiritish, bekor qilish
  js/config.js                  SOZLAMALAR (kontrakt manzili)
  js/common.js                  Umumiy funksiyalar (RPC, MetaMask, QR, xesh)
  js/diploma.js                 Diplom blankasini chizish va PDF yasash
vercel.json                     Vercel sozlamalari
```

## Kontrakt

| Funksiya | Kim | Vazifasi |
|---|---|---|
| `issueDiploma(name, degree, specialty, number, year, pdfHash)` | faqat owner | Diplom kiritish |
| `revokeDiploma(id, reason)` | faqat owner | Diplomni bekor qilish |
| `getDiploma(id)` | hamma | Diplom ma'lumoti va mavjudligi |
| `computeId(number)` | hamma | `id = keccak256(diplom raqami)` |
| `totalDiplomas()`, `diplomaIdAt(i)` | hamma | Ro'yxat |
| `transferOwnership(addr)` | faqat owner | Universitet akkauntini almashtirish |

Diplom raqami normallashtiriladi (bo'shliqlar olib tashlanadi, katta harf): `b 2026 000123` → `B2026000123`.

## Ishga tushirish

### 1. Tayyorgarlik
- Brauzerga [MetaMask](https://metamask.io) o'rnating, universitet uchun alohida akkaunt yarating.
- Sepolia test ETH oling (masalan: Google Cloud Web3 faucet, Alchemy yoki Infura Sepolia faucet).

### 2. Lokal ishga tushirish
```bash
npm install
npm run build      # kontraktni kompilyatsiya qiladi
npm run dev        # http://localhost:3000
```

### 3. Kontraktni joylash (bir marta)
1. `http://localhost:3000/admin` (yoki Vercel'dagi `/admin`) → **MetaMask'ga ulanish**.
2. Universitet nomini yozing → **Joylash** → MetaMask'da tasdiqlang.
3. Chiqqan manzil va blok raqamini `public/js/config.js` ga yozing:
   ```js
   contractAddress: "0x…",
   deployBlock: 1234567,
   ```
   (Shu qadamgacha manzil faqat sizning brauzeringizda saqlanadi.)

### 4. Vercel'ga joylash
**GitHub orqali:** loyihani GitHub repoga yuklang → [vercel.com/new](https://vercel.com/new) → repoyni import qiling. Sozlamalar `vercel.json` dan avtomatik olinadi (Build: `npm run build`, Output: `public`).

**CLI orqali:**
```bash
npm i -g vercel
vercel          # sinov
vercel --prod   # asosiy domen
```

`config.js` dagi manzilni o'zgartirgandan keyin qayta deploy qiling. Agar maxsus domen ulasangiz, QR kodlar shu domenga ishora qilishi uchun `siteUrl` ga uni yozing.

### 5. Foydalanish
- **Universitet:** `/admin` → diplom ma'lumotlari → **Yasash va tarmoqqa kiritish**. Tizim kiritilgan ma'lumotlar asosida A4 diplom blankasini (QR kod, raqam, sana, rektor imzosi bilan) PDF qilib yasaydi, uning SHA-256 xeshini tarmoqqa yozadi va PDF ni yuklab beradi. **Ko'rib chiqish** tugmasi bilan blankani oldindan ko'rish mumkin. Xohlasangiz, «O'z PDF faylimni yuklash» rejimida tayyor faylingizni ham kiritish mumkin.
  > Faqat kiritish paytida berilgan PDF asl nusxa hisoblanadi. Qayta yasalgan faylning xeshi boshqacha bo'ladi, shuning uchun u faylni saqlab qo'ying.
- **Tekshiruvchi:** QR ni telefon kamerasi bilan skanerlaydi yoki bosh sahifada diplom raqamini kiritadi → «Diplom haqiqiy» / «Bekor qilingan» / «Topilmadi».

## Muhim eslatmalar
- Blokcheyndagi ma'lumot **ochiq va o'chirilmaydi**. Real loyihada shaxsiy ma'lumotlarni (F.I.Sh.) to'liq yozish o'rniga faqat xesh saqlash, shaxsiy ma'lumotlarni himoya qilish qonunchiligini hisobga olish tavsiya etiladi.
- Sepolia — test tarmog'i; asosiy tarmoqqa o'tish uchun `config.js` dagi `chainId`, `rpcUrls`, `explorer` qiymatlarini almashtirish kifoya.
- Universitet akkauntining maxfiy kaliti (seed phrase) hech qachon kodga yoki repoga yozilmaydi — barcha tranzaksiyalar MetaMask orqali imzolanadi.

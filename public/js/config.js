// ====== SOZLAMALAR ======
// Kontrakt joylangandan keyin (admin sahifasida "Kontraktni joylash") chiqqan
// manzilni shu yerga yozing va Vercel'ga qayta deploy qiling.
export const CONFIG = {
  contractAddress: "0x64CAD684Bb3f430978AaF8b2887DBfe83c1CfA1f", // masalan: "0x1234...abcd"
  deployBlock: 0,      // kontrakt joylangan blok raqami (tranzaksiyalarni topish uchun)

  chainId: 11155111,
  chainIdHex: "0xaa36a7",
  chainName: "Sepolia",
  explorer: "https://sepolia.etherscan.io",
  // Tekshiruvchilar uchun ochiq RPC (MetaMask kerak emas). Navbat bilan sinab ko'riladi.
  rpcUrls: [
    "https://ethereum-sepolia-rpc.publicnode.com",
    "https://sepolia.drpc.org",
    "https://rpc.sepolia.org",
  ],
  // Havola, QR va PDF fayllar uchun sayt manzili. Bo'sh bo'lsa joriy domen ishlatiladi.
  siteUrl: "https://btloyiha-diplom.vercel.app",
  // Diplom PDF fayllari shu yo'lda turadi: <siteUrl>/a/<diplom raqami>.pdf
  pdfPath: "/a",

  // Ta'lim yo'nalishlari (formadagi tanlov ro'yxati). Kerak bo'lsa kodlari bilan o'zgartiring.
  specialties: [
    "Kompyuter injiniringi",
    "Dasturiy injiniring",
    "Axborot tizimlari va texnologiyalari",
    "Axborot xavfsizligi",
    "Sun'iy intellekt",
    "Amaliy matematika",
    "Matematika",
    "Fizika",
    "Kimyo",
    "Biologiya",
    "Iqtisodiyot",
    "Jurnalistika",
    "Psixologiya",
    "Tarix",
    "Filologiya va tillarni o'qitish (ingliz tili)",
    "Filologiya va tillarni o'qitish (o'zbek tili)",
  ],

  // Diplom raqami shabloni: <prefiks>-<yil>-<tartib raqami>, masalan B-2026-000001
  numberPrefix: { "Bakalavr": "B", "Magistr": "M", "Doktorantura (PhD)": "D" },
  numberDigits: 6,
};

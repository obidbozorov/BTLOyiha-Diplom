// ====== SOZLAMALAR ======
// Kontrakt joylangandan keyin (admin sahifasida "Kontraktni joylash") chiqqan
// manzilni shu yerga yozing va Vercel'ga qayta deploy qiling.
export const CONFIG = {
  contractAddress: "", // masalan: "0x1234...abcd"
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
  // Havola va QR uchun sayt manzili. Bo'sh bo'lsa joriy domen ishlatiladi.
  siteUrl: "",
};

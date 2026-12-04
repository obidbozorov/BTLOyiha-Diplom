// Kontraktni kompilyatsiya qiladi va brauzer kutubxonalarini public/vendor ga ko'chiradi.
// Ishga tushirish: npm run build
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const solc = require("solc");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");

// 1) Solidity kompilyatsiyasi
const source = fs.readFileSync(path.join(root, "contracts", "DiplomaRegistry.sol"), "utf8");
const input = {
  language: "Solidity",
  sources: { "DiplomaRegistry.sol": { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    viaIR: true,
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};
const output = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (output.errors || []).filter((e) => e.severity === "error");
for (const e of output.errors || []) console.log(e.formattedMessage);
if (errors.length) process.exit(1);

const c = output.contracts["DiplomaRegistry.sol"].DiplomaRegistry;
const artifact = { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object, compiler: solc.version() };
fs.mkdirSync(path.join(root, "artifacts"), { recursive: true });
fs.writeFileSync(path.join(root, "artifacts", "DiplomaRegistry.json"), JSON.stringify(artifact, null, 2));
fs.writeFileSync(
  path.join(pub, "js", "artifact.js"),
  "// Avtomatik yaratilgan (scripts/build.mjs). Qo'lda tahrirlamang.\nexport const ARTIFACT = " +
    JSON.stringify(artifact) + ";\n"
);
console.log("Kontrakt kompilyatsiya qilindi:", solc.version());

// 2) Kutubxonalarni ko'chirish
const vendor = path.join(pub, "vendor");
fs.mkdirSync(vendor, { recursive: true });
fs.copyFileSync(path.join(root, "node_modules/ethers/dist/ethers.min.js"), path.join(vendor, "ethers.min.js"));
fs.copyFileSync(path.join(root, "node_modules/qrcode-generator/qrcode.js"), path.join(vendor, "qrcode.js"));
fs.copyFileSync(path.join(root, "node_modules/jspdf/dist/jspdf.umd.min.js"), path.join(vendor, "jspdf.umd.min.js"));
console.log("Kutubxonalar public/vendor ga ko'chirildi.");

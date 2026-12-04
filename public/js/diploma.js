// Diplom blankasini kiritilgan ma'lumotlar asosida chizish (canvas) va PDF yasash.
// Canvas tizim shriftlaridan foydalanadi, shuning uchun lotin va kirill harflari to'g'ri chiqadi.
import { drawQR } from "./common.js";

// A4 albom (297 x 210 mm), ~200 dpi
const W = 2339, H = 1654;
const SERIF = `Georgia, "Times New Roman", "Noto Serif", serif`;
const SANS = `"Segoe UI", Roboto, Arial, sans-serif`;
const QR = { size: 300, x: W - 240 - 300, y: 1235 };
const NAVY = "#14306b", GOLD = "#b8892b", INK = "#1d2433", MUTED = "#5a6478";

const DEGREE_TEXT = {
  "Bakalavr": "BAKALAVR",
  "Magistr": "MAGISTR",
  "Doktorantura (PhD)": "FALSAFA DOKTORI (PhD)",
};

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{university:string, studentName:string, degree:string, specialty:string,
 *          diplomaNumber:string, graduationYear:number|string, issuedDate:Date,
 *          rector?:string, url:string, id:string}} d
 */
export function renderDiploma(canvas, d) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // Fon
  const bg = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, W * 0.75);
  bg.addColorStop(0, "#fffdf6");
  bg.addColorStop(1, "#f3ead3");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  guilloche(ctx);

  // Ramkalar
  frame(ctx, 50, NAVY, 16);
  frame(ctx, 84, GOLD, 4);
  frame(ctx, 100, GOLD, 1.5);
  for (const [x, y] of [[100, 100], [W - 100, 100], [100, H - 100], [W - 100, H - 100]]) corner(ctx, x, y);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const cx = W / 2;

  // Sarlavha qismi
  ctx.fillStyle = MUTED;
  ctx.font = `600 34px ${SANS}`;
  spaced(ctx, "O'ZBEKISTON RESPUBLIKASI", cx, 215, 6);

  ctx.fillStyle = NAVY;
  fitText(ctx, (d.university || "").toUpperCase(), cx, 290, W - 520, 56, `700 {s}px ${SERIF}`);

  ctx.fillStyle = GOLD;
  ctx.font = `700 170px ${SERIF}`;
  spaced(ctx, "DIPLOM", cx, 480, 30);
  ornamentLine(ctx, cx, 530, 520);

  // Asosiy matn
  ctx.fillStyle = MUTED;
  ctx.font = `italic 44px ${SERIF}`;
  ctx.fillText("Ushbu diplom", cx, 640);

  ctx.fillStyle = INK;
  fitText(ctx, d.studentName || "", cx, 760, W - 560, 104, `700 {s}px ${SERIF}`);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  line(ctx, cx - 700, 795, cx + 700, 795);

  ctx.fillStyle = MUTED;
  ctx.font = `44px ${SERIF}`;
  ctx.fillText(`${d.graduationYear}-yilda oliy ta'lim muassasasini tamomlagani va`, cx, 880);

  ctx.fillStyle = INK;
  fitText(ctx, `«${d.specialty || ""}»`, cx, 965, W - 600, 56, `600 {s}px ${SERIF}`);

  ctx.fillStyle = MUTED;
  ctx.font = `44px ${SERIF}`;
  ctx.fillText("ta'lim yo'nalishi bo'yicha", cx, 1040);

  ctx.fillStyle = NAVY;
  ctx.font = `700 76px ${SERIF}`;
  spaced(ctx, DEGREE_TEXT[d.degree] || String(d.degree || "").toUpperCase(), cx, 1150, 8);

  ctx.fillStyle = MUTED;
  ctx.font = `44px ${SERIF}`;
  ctx.fillText("darajasi berilganligini tasdiqlaydi.", cx, 1225);

  // Pastki qism: rekvizitlar (chap), muhr (o'rta), QR (o'ng)
  const date = d.issuedDate instanceof Date ? d.issuedDate : new Date(d.issuedDate || Date.now());
  const dateStr = `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;

  ctx.textAlign = "left";
  const lx = 240;
  label(ctx, "Diplom raqami", lx, 1340);
  value(ctx, d.diplomaNumber || "", lx, 1395);
  label(ctx, "Berilgan sana", lx, 1460);
  value(ctx, dateStr, lx, 1515);

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  line(ctx, 720, 1500, 1120, 1500);
  ctx.fillStyle = MUTED;
  ctx.font = `30px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText("Rektor", 920, 1540);
  if (d.rector) {
    ctx.fillStyle = INK;
    ctx.font = `600 36px ${SERIF}`;
    ctx.fillText(d.rector, 920, 1485);
  }

  seal(ctx, 1260, 1420, d.university || "");

  // QR va blokcheyn belgisi
  const { size: qrSize, x: qx, y: qy } = QR;
  const q = drawQR(document.createElement("canvas"), d.url, qrSize);
  ctx.fillStyle = "#fff";
  ctx.fillRect(qx - 8, qy - 8, qrSize + 16, qrSize + 16);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(q, qx, qy, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;
  ctx.textAlign = "right";
  ctx.fillStyle = NAVY;
  ctx.font = `700 30px ${SANS}`;
  ctx.fillText("Blokcheynda tekshiring", qx - 30, qy + 120);
  ctx.fillStyle = MUTED;
  ctx.font = `26px ${SANS}`;
  ctx.fillText("Ethereum Sepolia", qx - 30, qy + 162);
  ctx.font = `22px ui-monospace, Consolas, monospace`;
  ctx.fillText(`ID ${d.id.slice(0, 10)}…${d.id.slice(-6)}`, qx - 30, qy + 200);

  return canvas;
}

/** Diplomni PDF qilib qaytaradi (Blob). Xesh aynan shu baytlardan hisoblanadi. */
export function diplomaPdf(canvas, d) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `Diplom ${d.diplomaNumber} — ${d.studentName}`,
    subject: d.url,
    author: d.university,
    creator: "Diplom reyestri (Ethereum Sepolia)",
  });
  doc.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 297, 210);
  // QR ustiga bosiladigan havola (piksel -> mm)
  const k = 297 / W;
  doc.link(QR.x * k, QR.y * k, QR.size * k, QR.size * k, { url: d.url });
  return doc.output("blob");
}

// ---------- yordamchi chizish funksiyalari ----------
function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function frame(ctx, inset, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
}
function corner(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = GOLD;
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-14, -14, 28, 28);
  ctx.fillStyle = "#fffdf6";
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();
}
function guilloche(ctx) {
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 1.2;
  const cx = W / 2, cy = H / 2 + 40;
  for (let k = 0; k < 36; k++) {
    ctx.beginPath();
    for (let t = 0; t <= Math.PI * 2 + 0.01; t += 0.02) {
      const r = 420 + 60 * Math.sin(7 * t + k * 0.35);
      const x = cx + r * Math.cos(t) * 1.45, y = cy + r * Math.sin(t);
      t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
function ornamentLine(ctx, cx, y, half) {
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  line(ctx, cx - half, y, cx - 30, y);
  line(ctx, cx + 30, y, cx + half, y);
  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = GOLD;
  ctx.fillRect(-12, -12, 24, 24);
  ctx.restore();
}
function spaced(ctx, text, cx, y, spacing) {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  const align = ctx.textAlign;
  ctx.textAlign = "left";
  let x = cx - total / 2;
  chars.forEach((c, i) => { ctx.fillText(c, x, y); x += widths[i] + spacing; });
  ctx.textAlign = align;
}
/** Matnni berilgan kenglikka sig'dirish uchun shrift o'lchamini kichraytiradi. */
function fitText(ctx, text, x, y, maxW, size, fontTpl) {
  let s = size;
  do { ctx.font = fontTpl.replace("{s}", s); } while (ctx.measureText(text).width > maxW && --s > 18);
  ctx.fillText(text, x, y);
}
function label(ctx, t, x, y) {
  ctx.fillStyle = MUTED;
  ctx.font = `28px ${SANS}`;
  ctx.fillText(t.toUpperCase(), x, y);
}
function value(ctx, t, x, y) {
  ctx.fillStyle = INK;
  ctx.font = `700 44px ${SERIF}`;
  ctx.fillText(t, x, y);
}
function seal(ctx, x, y, text) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "rgba(20,48,107,.75)";
  ctx.fillStyle = "rgba(20,48,107,.75)";
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 84, 0, Math.PI * 2); ctx.stroke();
  // Aylana bo'ylab matn
  const t = (text.toUpperCase() + " • ").slice(0, 60);
  ctx.font = `600 22px ${SANS}`;
  ctx.textAlign = "center";
  const step = (Math.PI * 2) / t.length;
  [...t].forEach((ch, i) => {
    ctx.save();
    ctx.rotate(i * step);
    ctx.fillText(ch, 0, -96);
    ctx.restore();
  });
  ctx.font = `700 64px ${SERIF}`;
  ctx.textBaseline = "middle";
  ctx.fillText("✓", 0, -6);
  ctx.font = `600 18px ${SANS}`;
  ctx.fillText("BLOKCHEYN", 0, 48);
  ctx.restore();
}

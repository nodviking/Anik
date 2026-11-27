// Writes the synthetic training images for the demo case, drawn with code (no image model, no photos, no faces):
// a typed complaint letter scan, a threat message screenshot mock, and a CCTV style still of an empty traffic circle.
// Each carries "SYNTHETIC TRAINING" on the image. Output: src/server/ps03/images/*.svg (read by the seed as evidence).
// Usage: node tools/make-training-images.mjs
import { mkdirSync, writeFileSync } from 'fs';

const out = new URL('../src/server/ps03/images/', import.meta.url);
mkdirSync(out, { recursive: true });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mark = (w, h) => `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" transform="rotate(-24 ${w / 2} ${h / 2})" font-family="Helvetica, Arial" font-size="${Math.round(w / 11)}" font-weight="700" fill="#b0281c" opacity="0.13">SYNTHETIC TRAINING</text>`;

// 1. Complaint letter, as a flatbed scan of a typed page
{
  const w = 820, h = 1060;
  const lines = [
    'To,', 'The Station House Officer,', 'Cyber Police Station, Ajmer', '', 'Date: 26-09-2026', '',
    'Subject: Complaint of extortion by threat of morphed photographs', '', 'Sir,', '',
    'From 4 September 2026 I have received repeated calls from mobile number 7340512998.',
    'The caller first said he was a loan recovery agent. He then threatened to send',
    'morphed photographs of me to my family and customers unless I paid money.',
    '', 'On 24 September 2026 I was told to bring cash. At about 15:30 I handed over',
    'Rs 6.5 lakh to two men on a motorcycle near Panchsheel Circle, Vaishali Nagar,',
    'Ajmer. The caller rang me again after the hand over.', '',
    'My own mobile number is 9829563104 (Airtel). I give my call records with consent.',
    '', 'I request that action be taken.', '', 'Yours faithfully,', '(signature)', 'Complainant, Ana Sagar, Ajmer',
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><filter id="paper"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.93  0 0 0 0 0.92  0 0 0 0 0.88  0 0 0 0.09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>
<rect width="${w}" height="${h}" fill="#f7f5ef"/><rect width="${w}" height="${h}" filter="url(#paper)"/>
<rect x="0" y="0" width="${w}" height="44" fill="#e9e6de"/><text x="24" y="28" font-family="Helvetica, Arial" font-size="15" fill="#555">SYNTHETIC TRAINING DOCUMENT · scanned copy of complaint · page 1 of 1</text>
${lines.map((l, i) => `<text x="80" y="${120 + i * 34}" font-family="Courier New, monospace" font-size="19" fill="#2a2a2a">${esc(l)}</text>`).join('\n')}
<path d="M 92 ${120 + 22 * 34 + 6} c 20 -18 40 10 60 -6 s 30 12 50 -4 s 24 8 40 -2" fill="none" stroke="#33415c" stroke-width="2"/>
${mark(w, h)}
</svg>`;
  writeFileSync(new URL('complaint-scan.svg', out), svg);
}

// 2. Threat messages, as a phone screenshot mock. The photo itself is withheld; no face is drawn.
{
  const w = 420, h = 860;
  const msgs = [
    ['in', '19 Sep, 21:42', 'Loan recovery. Pay what you owe or face consequences.'],
    ['in', '21 Sep, 22:05', 'We have your photos. Your family and customers will see them.'],
    ['img', '21 Sep, 22:06', '[photo withheld from the board: morphed image, not displayed]'],
    ['in', '23 Sep, 20:11', 'Tomorrow. Cash. We will tell you where.'],
    ['out', '23 Sep, 20:15', 'Please do not send anything. I will arrange.'],
    ['in', '24 Sep, 13:58', 'Panchsheel Circle, 3:30. Come alone.'],
  ];
  let y = 150;
  const wrap = (t, n) => { const out = []; let cur = ''; for (const word of t.split(' ')) { if ((cur + ' ' + word).trim().length > n) { out.push(cur.trim()); cur = word; } else cur += ' ' + word; } out.push(cur.trim()); return out; };
  const bubbles = msgs.map(([dir, at, text]) => {
    const ls = wrap(text, 30), bh = 22 + ls.length * 22 + 18, bw = 300, x = dir === 'out' ? w - bw - 18 : 18;
    const fill = dir === 'out' ? '#d8f0d2' : dir === 'img' ? '#e4e4e4' : '#ffffff';
    const s = `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="14" fill="${fill}" stroke="#d0d0d0"/>
${ls.map((l, i) => `<text x="${x + 14}" y="${y + 28 + i * 22}" font-family="Helvetica, Arial" font-size="16" fill="#222" ${dir === 'img' ? 'font-style="italic"' : ''}>${esc(l)}</text>`).join('')}
<text x="${x + bw - 12}" y="${y + bh - 8}" text-anchor="end" font-family="Helvetica, Arial" font-size="12" fill="#777">${at}</text>`;
    y += bh + 16; return s;
  }).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" rx="36" fill="#1b1b1b"/><rect x="10" y="10" width="${w - 20}" height="${h - 20}" rx="28" fill="#ece5dd"/>
<rect x="10" y="10" width="${w - 20}" height="110" rx="28" fill="#2f5d50"/><rect x="10" y="80" width="${w - 20}" height="40" fill="#2f5d50"/>
<circle cx="56" cy="78" r="20" fill="#9fb8b0"/><text x="56" y="84" text-anchor="middle" font-family="Helvetica, Arial" font-size="15" fill="#2f5d50">?</text>
<text x="88" y="74" font-family="Helvetica, Arial" font-size="18" font-weight="700" fill="#fff">+91 73405 12998</text><text x="88" y="96" font-family="Helvetica, Arial" font-size="13" fill="#d6e6e1">Screenshot given by the complainant</text>
${bubbles}
<text x="${w / 2}" y="${h - 26}" text-anchor="middle" font-family="Helvetica, Arial" font-size="12" fill="#666">SYNTHETIC TRAINING DOCUMENT · message mock, not a real chat</text>
${mark(w, h)}
</svg>`;
  writeFileSync(new URL('threat-messages.svg', out), svg);
}

// 3. CCTV style still of an empty traffic circle, grey and blurred, with a timestamp. No people, no plates.
{
  const w = 960, h = 540;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><filter id="b"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="1.4" seed="3"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.16 0"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>
<rect width="${w}" height="${h}" fill="#6f6f6f"/>
<g filter="url(#b)">
  <rect y="0" width="${w}" height="190" fill="#9a9a9a"/>
  <rect x="40" y="70" width="170" height="130" fill="#7d7d7d"/><rect x="230" y="40" width="120" height="160" fill="#858585"/><rect x="700" y="60" width="220" height="140" fill="#7a7a7a"/>
  <polygon points="0,540 360,200 600,200 960,540" fill="#5c5c5c"/>
  <ellipse cx="480" cy="300" rx="190" ry="62" fill="#8c8c8c"/><ellipse cx="480" cy="296" rx="150" ry="44" fill="#7b8a7b"/>
  <rect x="472" y="210" width="16" height="80" fill="#a5a5a5"/>
  <path d="M 300 420 L 420 360 M 540 360 L 660 420" stroke="#d0d0d0" stroke-width="6" stroke-dasharray="26 18"/>
</g>
<rect width="${w}" height="${h}" filter="url(#grain)"/>
<rect x="0" y="0" width="${w}" height="40" fill="#000" opacity="0.55"/>
<text x="16" y="27" font-family="Courier New, monospace" font-size="20" fill="#f2f2f2">CAM 03  PANCHSHEEL CIRCLE  24-09-2026 15:31:07</text>
<text x="${w - 16}" y="${h - 16}" text-anchor="end" font-family="Courier New, monospace" font-size="16" fill="#f2f2f2">SYNTHETIC TRAINING · drawn scene, no people</text>
${mark(w, h)}
</svg>`;
  writeFileSync(new URL('cctv-panchsheel.svg', out), svg);
}
console.log('Wrote 3 synthetic training images to src/server/ps03/images/');

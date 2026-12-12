// Generates 25 deterministic illustrated avatars (flat shapes, brand palette). No dependencies.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'binder', 'assets', 'seed-avatars');
const COUNT = 25;
const BACKGROUNDS = ['#4335A7', '#80C4E9', '#FFF6E9', '#FF7F3E'];
const SKINS = ['#F6D5B8', '#E8B48A', '#C98B5E', '#A8693F', '#7A4A2B'];
const HAIRS = ['#1E1848', '#3B2A20', '#6B4226', '#B5651D', '#2B2B2B'];
const SHIRTS = ['#4335A7', '#FF7F3E', '#80C4E9', '#FFF6E9', '#1E1848'];
const INK = '#1E1848';

function pickOther(list, index, avoid) {
  const choice = list[index % list.length];
  return choice === avoid ? list[(index + 1) % list.length] : choice;
}

function hair(style, color) {
  switch (style) {
    case 0: return `<path d="M210 330 Q210 190 300 190 Q390 190 390 330 Q360 250 300 250 Q240 250 210 330Z" fill="${color}"/>`;
    case 1: return `<path d="M200 380 Q190 180 300 180 Q410 180 400 380 L380 300 Q300 230 220 300Z" fill="${color}"/><rect x="198" y="300" width="30" height="130" rx="15" fill="${color}"/><rect x="372" y="300" width="30" height="130" rx="15" fill="${color}"/>`;
    case 2: return `<circle cx="300" cy="170" r="60" fill="${color}"/><path d="M212 320 Q215 200 300 200 Q385 200 388 320 Q350 245 300 245 Q250 245 212 320Z" fill="${color}"/>`;
    case 3: return `<path d="M212 330 Q205 195 300 195 Q395 195 388 330 Q340 270 300 270 Q260 270 212 330Z" fill="${color}"/><circle cx="215" cy="300" r="26" fill="${color}"/><circle cx="385" cy="300" r="26" fill="${color}"/>`;
    default: return `<path d="M214 320 Q220 215 300 210 Q380 215 386 320 Q330 230 214 320Z" fill="${color}"/>`;
  }
}

function glasses(on) {
  if (!on) return '';
  return `<g fill="none" stroke="${INK}" stroke-width="6"><circle cx="262" cy="355" r="24"/><circle cx="338" cy="355" r="24"/><path d="M286 355 H314"/></g>`;
}

function avatar(i) {
  const bg = BACKGROUNDS[i % BACKGROUNDS.length];
  const skin = SKINS[(i * 3 + 1) % SKINS.length];
  const hairColor = HAIRS[(i * 2 + 1) % HAIRS.length];
  const shirt = pickOther(SHIRTS, i * 2 + 2, bg);
  const style = (i * 7 + 2) % 5;
  const smile = i % 2 === 0 ? 'M270 405 Q300 430 330 405' : 'M272 408 Q300 422 328 408';
  const backHair = style === 1 ? hair(style, hairColor) : '';
  const frontHair = style === 1 ? '' : hair(style, hairColor);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800" role="img" aria-label="Illustrated student avatar ${i + 1}">
  <rect width="600" height="800" fill="${bg}"/>
  <circle cx="480" cy="140" r="70" fill="${bg === '#FFF6E9' ? '#80C4E9' : '#FFF6E9'}" opacity="0.35"/>
  ${backHair}
  <path d="M110 800 Q120 560 300 540 Q480 560 490 800Z" fill="${shirt}"/>
  <path d="M255 540 Q300 600 345 540Z" fill="${skin}"/>
  <rect x="268" y="470" width="64" height="90" rx="26" fill="${skin}"/>
  <ellipse cx="300" cy="360" rx="92" ry="108" fill="${skin}"/>
  ${frontHair}
  <circle cx="262" cy="355" r="9" fill="${INK}"/>
  <circle cx="338" cy="355" r="9" fill="${INK}"/>
  ${glasses(i % 3 === 0)}
  <path d="${smile}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
  <circle cx="240" cy="395" r="12" fill="#FF7F3E" opacity="0.3"/>
  <circle cx="360" cy="395" r="12" fill="#FF7F3E" opacity="0.3"/>
</svg>
`;
}

mkdirSync(OUT_DIR, { recursive: true });
for (let i = 0; i < COUNT; i += 1) {
  const name = `avatar-${String(i + 1).padStart(2, '0')}.svg`;
  writeFileSync(join(OUT_DIR, name), avatar(i));
}
console.log(`Wrote ${COUNT} avatars to ${OUT_DIR}`);

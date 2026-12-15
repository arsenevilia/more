// Пиксельный папа: нарисованные спрайты под погоду (dad/*.png).
const SPRITES = ['puffer', 'turtleneck', 'tshirt', 'summer', 'swim', 'rain'];
const imgs = {};
for (const k of SPRITES) { const i = new Image(); i.src = `dad/${k}.png`; imgs[k] = i; }

export function outfitFor(w) {
  if (w.swim) return 'swim';
  const t = w.feels;
  if (t < 4) return 'puffer';
  if (t < 14) return 'turtleneck';
  if (t < 24) return 'tshirt';
  return 'summer';
}

export const OUTFIT_NAMES = {
  puffer: 'пуховик и кепка', turtleneck: 'чёрная водолазка', tshirt: 'чёрная футболка',
  summer: 'футболка и шорты', swim: 'плавки — время моржевать',
};

// Спрайт под одежду; в дождь — с зонтом (кроме моржа). Пока картинка грузится — null.
export function drawDad(outfit, rain) {
  const k = rain && outfit !== 'swim' && outfit !== 'summer' ? 'rain' : outfit;
  const i = imgs[k];
  return i.complete && i.naturalWidth ? i : null;
}

// Где у спрайта стаканчик кофе (доля ширины/высоты) — для пара.
export const CUP = { puffer: [.42, .4], turtleneck: [.33, .36], tshirt: [.6, .45], summer: [.6, .42], rain: [.5, .62] };

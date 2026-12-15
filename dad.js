// Пиксельный папа: седой ёжик, седая борода, крепкий. Одежда по погоде.
// Рисуется на canvas 16x28, кадры для лёгкого покачивания.
const C = {
  skin: '#e0a07a', skinD: '#b97a58', hair: '#d9d6cf', beard: '#c9c4bb', eye: '#2a2a2a',
  black: '#1d1e22', blackL: '#33353b', grey: '#8d9096', greyD: '#6c6f75', jeans: '#9aa0a6',
  puffer: '#1f2329', pufferL: '#3a3f47', cap: '#121316', trunks: '#3b4756', shoe: '#0d0d0d',
  cup: '#f4efe6', lid: '#3b2a20', umbrella: '#2b5f8a', umbrellaD: '#1d4566', shorts: '#4a5a4a',
};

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

export function drawDad(outfit, rain, frame = 0) {
  const W = 20, H = 30;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const px = (x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const ox = 4, bob = frame % 2;
  const y0 = 2 + (rain ? 3 : 0);

  // зонт
  if (rain) {
    px(ox - 2, 1, C.umbrella, 16, 2); px(ox, 0, C.umbrella, 12, 1); px(ox - 3, 3, C.umbrellaD, 18, 1);
    px(ox + 11, 4, C.black, 1, 10);
  }
  const hy = y0 + bob * 0;
  // голова
  px(ox + 3, hy + 1, C.skin, 6, 6);
  if (outfit === 'puffer') { px(ox + 2, hy, C.cap, 8, 2); px(ox + 8, hy + 2, C.cap, 3, 1); }
  else { px(ox + 3, hy, C.hair, 6, 1); px(ox + 2, hy + 1, C.hair, 1, 2); px(ox + 9, hy + 1, C.hair, 1, 2); }
  px(ox + 4, hy + 3, C.eye); px(ox + 7, hy + 3, C.eye);
  px(ox + 3, hy + 5, C.beard, 6, 2); px(ox + 5, hy + 5, C.skinD, 2, 1);
  // шея
  px(ox + 5, hy + 7, outfit === 'turtleneck' ? C.black : C.skin, 2, 1);

  const by = hy + 8;
  const torso = { puffer: C.puffer, turtleneck: C.black, tshirt: C.black, summer: C.blackL, swim: C.skin }[outfit];
  // торс (широкие плечи)
  px(ox + 1, by, torso, 10, 8);
  if (outfit === 'puffer') { for (let i = 0; i < 4; i++) px(ox + 1, by + 1 + i * 2, C.pufferL, 10, 1); px(ox + 6, by, C.pufferL, 1, 8); }
  if (outfit === 'swim') { px(ox + 3, by + 2, C.skinD, 2, 1); px(ox + 7, by + 2, C.skinD, 2, 1); }
  // руки
  const arm = (outfit === 'tshirt' || outfit === 'summer' || outfit === 'swim') ? C.skin : torso;
  px(ox - 1, by + 1, arm, 2, 6); px(ox + 11, by + 1, arm, 2, 5);
  if (arm !== C.skin) { px(ox - 1, by + 7, C.skin, 2, 1); }
  if (outfit === 'tshirt' || outfit === 'summer') { px(ox - 1, by, torso, 2, 2); px(ox + 11, by, torso, 2, 2); }
  // кофе в правой руке (если не плавает)
  if (outfit !== 'swim') { px(ox + 12, by + 5, C.cup, 3, 4); px(ox + 12, by + 5, C.lid, 3, 1); px(ox + 12, by + 7, '#c9a27a', 3, 1); }
  else { px(ox + 1, by + 7, C.skinD, 1, 1); px(ox + 10, by + 7, C.skinD, 1, 1); } // руки в боки

  // низ
  const ly = by + 8;
  if (outfit === 'swim') {
    px(ox + 2, ly, C.trunks, 8, 3); px(ox + 2, ly + 3, C.skin, 3, 6); px(ox + 7, ly + 3, C.skin, 3, 6);
    px(ox + 2, ly + 9, C.skinD, 3, 1); px(ox + 7, ly + 9, C.skinD, 3, 1);
  } else {
    const pants = outfit === 'summer' ? C.shorts : outfit === 'puffer' ? C.black : C.jeans;
    px(ox + 2, ly, pants, 8, 2);
    const legL = outfit === 'summer' ? 4 : 8;
    px(ox + 2, ly + 2, pants, 3, legL - 2 + (outfit === 'summer' ? 0 : 0)); px(ox + 7, ly + 2, pants, 3, legL - 2);
    if (outfit === 'summer') { px(ox + 2, ly + 4, C.skin, 3, 4); px(ox + 7, ly + 4, C.skin, 3, 4); }
    else { px(ox + 2, ly + 2 + legL - 2, pants, 3, 0); }
    px(ox + 1, ly + 8, C.shoe, 4, 2); px(ox + 7, ly + 8, C.shoe, 4, 2);
  }
  return cv;
}

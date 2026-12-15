// «Находки»: трофеи с пляжа — монеты, кольца, украшения, часы, телефоны, очки.
// Фото и данные хранятся только на телефоне (IndexedDB).
const $ = s => document.querySelector(s);

export const CATS = {
  coin: { n: 'Монета', p: 'Монеты', e: '🪙' },
  ring: { n: 'Кольцо', p: 'Кольца', e: '💍' },
  jewelry: { n: 'Украшение', p: 'Украшения', e: '📿' },
  watch: { n: 'Часы', p: 'Часы', e: '⌚' },
  phone: { n: 'Телефон', p: 'Телефоны', e: '📱' },
  glasses: { n: 'Очки', p: 'Очки', e: '🕶' },
  other: { n: 'Другое', p: 'Другое', e: '🧭' },
};
const METALS = ['', 'золото', 'серебро', 'бижутерия'];
const COUNTRIES = ['Украина', 'СССР', 'Россия', 'Турция', 'Польша', 'Германия', 'Евро', 'США', 'Великобритания', 'Румыния', 'Молдова', 'Болгария', 'Грузия', 'Израиль', 'Другая'];

const db = new Promise((res, rej) => { const r = indexedDB.open('finds', 1); r.onupgradeneeded = () => r.result.createObjectStore('finds', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = rej; });
async function tx(mode, fn) { const d = await db; return new Promise((res, rej) => { const t = d.transaction('finds', mode); const r = fn(t.objectStore('finds')); t.oncomplete = () => res(r?.result); t.onerror = rej; }); }
const all = async () => ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => b.id - a.id);

async function shrink(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}

// ---------- ачивки ----------
function achievements(F) {
  const n = c => F.filter(f => f.cat === c).length;
  const coins = F.filter(f => f.cat === 'coin');
  const countries = new Set(coins.map(c => c.country).filter(Boolean));
  const years = coins.map(c => +c.year).filter(Boolean);
  const winter = F.some(f => [11, 0, 1].includes(new Date(f.id).getMonth()));
  const storm = F.some(f => f.storm);
  const days = new Set(F.map(f => f.day));
  return [
    ['Первая находка', '🎉', F.length >= 1],
    ['Первая монета', '🪙', n('coin') >= 1],
    ['10 монет', '💰', n('coin') >= 10],
    ['100 монет', '🏴‍☠️', n('coin') >= 100],
    ['Кольцо', '💍', n('ring') >= 1],
    ['Золото', '🥇', F.some(f => f.metal === 'золото')],
    ['Серебро', '🥈', F.some(f => f.metal === 'серебро')],
    ['5 стран', '🌍', countries.size >= 5],
    ['Монета СССР', '☭', coins.some(c => c.country === 'СССР')],
    ['Старше 1990', '📜', years.some(y => y < 1990)],
    ['Часы', '⌚', n('watch') >= 1],
    ['Вернул хозяину', '🤝', F.some(f => f.returned)],
    ['После шторма', '🌊', storm],
    ['Зимний поиск', '❄️', winter],
    ['7 дней с находкой', '🔥', days.size >= 7],
  ];
}

// ---------- «стоит ли сегодня искать» ----------
// Логика: шторм перемывает песок и вскрывает старый слой; ветер с берега (сгон) открывает мокрую полосу;
// после жарких людных дней летом теряют больше; дождь и сильная волна — мешают.
export function huntIndex({ W, M, c, month }) {
  let s = 45; const why = [];
  const H = M?.hourly; let maxWave = 0;
  if (H?.time) {
    const now = Date.now();
    H.time.forEach((t, i) => { const dt = now - new Date(t).getTime(); if (dt > 0 && dt < 48 * 36e5) maxWave = Math.max(maxWave, H.wave_height[i] || 0); });
  }
  if (maxWave >= 1.2) { s += 30; why.push(`за 2 дня был шторм (волна до ${maxWave.toFixed(1)} м) — песок перемыло, старые находки всплывают`); }
  else if (maxWave >= .7) { s += 12; why.push('недавно была волна — песок немного перемыло'); }
  if (c.dir >= 225 && c.dir <= 340 && c.wind >= 5) { s += 15; why.push('ветер с берега — сгон, открывается мокрая полоса у воды'); }
  if (c.dir >= 40 && c.dir <= 170 && c.wind >= 7) { s -= 10; why.push('ветер с моря — нагон, у воды узкая полоса'); }
  if ([5, 6, 7, 8].includes(month)) { s += 15; why.push('сезон: после людных пляжных дней теряют больше всего'); }
  if ([11, 0, 1].includes(month)) { s -= 5; why.push('зимой людей мало, зато после штормов попадается старое'); }
  if (c.wave >= 1.5) { s -= 25; why.push('сейчас высокая волна — к воде лучше не подходить'); }
  if (c.rainNow) { s -= 10; why.push('дождь — мокро и неудобно'); }
  s = Math.max(5, Math.min(98, Math.round(s)));
  const label = s >= 75 ? 'Отличный день для поиска' : s >= 55 ? 'Хороший день для поиска' : s >= 35 ? 'Обычный день' : 'Сегодня не лучший день';
  return { s, label, why };
}

// ---------- UI ----------
let ctx, filter = 'all', draft = null;
export function initFinds(c) {
  ctx = c;
  $('#btnFind').onclick = () => $('#findPhoto').click();
  $('#findPhoto').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    draft = { blob: await shrink(f), cat: 'coin' }; e.target.value = '';
    openForm();
  };
  $('#findForm').onsubmit = saveDraft;
  $('#findCancel').onclick = () => $('#findSheet').classList.add('hidden');
  $('#findView').onclick = e => { if (e.target.id === 'findView' || e.target.dataset.close) $('#findView').classList.add('hidden'); };
  renderFinds();
}

function openForm() {
  $('#fPreview').src = URL.createObjectURL(draft.blob);
  $('#fCountry').innerHTML = '<option value="">Страна —</option>' + COUNTRIES.map(c => `<option>${c}</option>`).join('');
  $('#fMetal').innerHTML = METALS.map(m => `<option value="${m}">${m || 'Металл —'}</option>`).join('');
  drawCats();
  $('#findSheet').classList.remove('hidden');
}
function drawCats() {
  $('#fCats').innerHTML = Object.entries(CATS).map(([k, v]) => `<button type="button" class="chip ${k === draft.cat ? 'on' : ''}" data-k="${k}">${v.e} ${v.n}</button>`).join('');
  $('#fCats').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; draft.cat = b.dataset.k; drawCats(); };
  $('#fCoin').classList.toggle('hidden', draft.cat !== 'coin');
}

async function saveDraft(e) {
  e.preventDefault();
  const c = ctx.cur();
  const rec = {
    id: Date.now(), day: ctx.dayKey(), cat: draft.cat, blob: draft.blob,
    country: draft.cat === 'coin' ? $('#fCountry').value : '', year: draft.cat === 'coin' ? $('#fYear').value : '',
    metal: $('#fMetal').value, note: $('#fNote').value.trim(), returned: $('#fReturned').checked,
    storm: c.wave >= 1.2, weather: `${ctx.deg(c.temp)} · волна ${c.wave.toFixed(1)} м`,
  };
  await tx('readwrite', s => s.put(rec));
  ['#fYear', '#fNote'].forEach(s => $(s).value = ''); $('#fReturned').checked = false;
  $('#findSheet').classList.add('hidden');
  const F = await all(), same = F.filter(f => f.cat === rec.cat).length;
  ctx.toast(`${CATS[rec.cat].e} Трофей дня сохранён!`, `${CATS[rec.cat].p}: ${same} в коллекции`);
  renderFinds();
}

export async function renderFinds() {
  const F = await all(), now = new Date();
  const coins = F.filter(f => f.cat === 'coin');
  const countries = new Set(coins.map(c => c.country).filter(Boolean));
  const month = F.filter(f => { const d = new Date(f.id); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }).length;
  $('#findStats').innerHTML = `
    <div class="tile"><div class="t-label">Всего находок</div><div class="t-val">${F.length}</div><div class="t-note">за всё время</div></div>
    <div class="tile"><div class="t-label">Монет</div><div class="t-val">${coins.length}</div><div class="t-note">${countries.size ? `из ${countries.size} стран` : 'страны не указаны'}</div></div>
    <div class="tile"><div class="t-label">В этом месяце</div><div class="t-val">${month}</div></div>
    <div class="tile"><div class="t-label">Самая старая монета</div><div class="t-val">${Math.min(...coins.map(c => +c.year).filter(Boolean)) || '—'}</div></div>`;

  const A = achievements(F);
  $('#badges').innerHTML = A.map(([n, e, ok]) => `<div class="badge ${ok ? 'ok' : ''}" title="${n}"><span>${e}</span><small>${n}</small></div>`).join('');
  $('#badgeCount').textContent = `${A.filter(a => a[2]).length} из ${A.length}`;

  const counts = Object.fromEntries(Object.keys(CATS).map(k => [k, F.filter(f => f.cat === k).length]));
  $('#findFilter').innerHTML = `<button class="chip ${filter === 'all' ? 'on' : ''}" data-k="all">Все · ${F.length}</button>` +
    Object.entries(CATS).filter(([k]) => counts[k]).map(([k, v]) => `<button class="chip ${filter === k ? 'on' : ''}" data-k="${k}">${v.e} ${v.p} · ${counts[k]}</button>`).join('');
  $('#findFilter').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; filter = b.dataset.k; renderFinds(); };

  const list = F.filter(f => filter === 'all' || f.cat === filter);
  $('#findGrid').innerHTML = list.map(f => `<figure data-id="${f.id}"><img src="${URL.createObjectURL(f.blob)}" alt=""><figcaption><b>${CATS[f.cat].e} ${f.cat === 'coin' && f.country ? f.country + (f.year ? ' ' + f.year : '') : CATS[f.cat].n}</b>${new Date(f.id).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</figcaption></figure>`).join('')
    || '<div class="empty">Пока пусто.<br>Нашёл что-то на песке — жми «Трофей дня» и сфотографируй.</div>';
  $('#findGrid').onclick = e => { const fg = e.target.closest('figure'); if (fg) view(list.find(f => f.id == fg.dataset.id)); };

  // коллекция монет по странам
  const byC = {}; coins.forEach(c => { const k = c.country || 'Не указана'; byC[k] = (byC[k] || 0) + 1; });
  $('#coinCountries').innerHTML = Object.entries(byC).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="row2"><span>${k}</span><b>${n}</b></div>`).join('') || '<div class="hint">Указывай страну у монет — здесь соберётся коллекция по странам.</div>';
}

function view(f) {
  const v = $('#findView');
  v.innerHTML = `<div class="viewer">
    <img src="${URL.createObjectURL(f.blob)}" alt="">
    <div class="v-body">
      <div class="c-main">${CATS[f.cat].e} ${CATS[f.cat].n}${f.metal ? ' · ' + f.metal : ''}</div>
      <div class="c-text">${new Date(f.id).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })} · ${f.weather || ''}</div>
      ${f.cat === 'coin' ? `<div class="c-text">${f.country || 'страна не указана'}${f.year ? ', ' + f.year : ''}</div>` : ''}
      ${f.note ? `<div class="c-text">«${f.note}»</div>` : ''}
      ${f.returned ? '<div class="c-text">🤝 Возвращено хозяину</div>' : ''}
      <div class="v-actions"><button class="btn ghost" data-close="1">Закрыть</button><button class="btn ghost danger" id="fDel">Удалить</button></div>
    </div></div>`;
  v.classList.remove('hidden');
  $('#fDel').onclick = async () => { if (!confirm('Удалить эту находку?')) return; await tx('readwrite', s => s.delete(f.id)); v.classList.add('hidden'); renderFinds(); };
}

// Резервная копия: рассветы, фотодневник и находки — в один файл .json (фото внутри, в base64).
// Отправляется через «Поделиться» (Telegram, Google Drive…) или скачивается.
const KEYS = ['dawns', 'dawnMeta'];

function openDb(name, store) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(store, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = rej;
  });
}
async function getAll(name, store) {
  const d = await openDb(name, store);
  return new Promise((res, rej) => { const q = d.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = rej; });
}
async function putAll(name, store, items) {
  const d = await openDb(name, store);
  return new Promise((res, rej) => { const t = d.transaction(store, 'readwrite'); const s = t.objectStore(store); items.forEach(i => s.put(i)); t.oncomplete = res; t.onerror = rej; });
}
const toB64 = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
const fromB64 = async url => (await fetch(url)).blob();

async function pack(items) { return Promise.all(items.map(async i => ({ ...i, blob: i.blob ? await toB64(i.blob) : null }))); }
async function unpack(items) { return Promise.all((items || []).map(async i => ({ ...i, blob: i.blob ? await fromB64(i.blob) : null }))); }

export async function exportAll() {
  const data = {
    app: 'lanzheron', version: 1, created: new Date().toISOString(),
    local: Object.fromEntries(KEYS.map(k => [k, localStorage.getItem(k)])),
    photos: await pack(await getAll('more', 'photos')),
    finds: await pack(await getAll('finds', 'finds')),
  };
  const day = new Date().toLocaleDateString('sv-SE');
  const file = new File([JSON.stringify(data)], `lanzheron-${day}.json`, { type: 'application/json' });
  const summary = `${data.finds.length} находок, ${data.photos.length} фото, ${JSON.parse(data.local.dawns || '[]').length} рассветов`;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Ланжерон — резервная копия', text: summary }); return summary; }
    catch (e) { if (e.name === 'AbortError') return null; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return summary;
}

// Восстановление: объединяет с тем, что уже есть (ничего не удаляет).
export async function importAll(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'lanzheron') throw new Error('Это не файл копии Ланжерона');
  const dawns = new Set([...JSON.parse(localStorage.getItem('dawns') || '[]'), ...JSON.parse(data.local?.dawns || '[]')]);
  localStorage.setItem('dawns', JSON.stringify([...dawns].sort()));
  const m1 = JSON.parse(localStorage.getItem('dawnMeta') || '{}'), m2 = JSON.parse(data.local?.dawnMeta || '{}');
  const min = (a, b) => a == null ? b : b == null ? a : Math.min(a, b), max = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
  localStorage.setItem('dawnMeta', JSON.stringify({ coldest: min(m1.coldest, m2.coldest), windiest: max(m1.windiest, m2.windiest) }));
  const photos = await unpack(data.photos), finds = await unpack(data.finds);
  await putAll('more', 'photos', photos);
  await putAll('finds', 'finds', finds);
  return `${finds.length} находок, ${photos.length} фото, ${dawns.size} рассветов`;
}

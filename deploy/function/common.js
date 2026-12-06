/* Ленивый тренер — общее для обоих хранилищ (YDB в облаке и файл на своём сервере).
   Данные приложения разложены на маленькие «единицы» (ключ → JSON): поле профиля, поле дня в дневнике, одна тренировка…
   Побеждает более позднее изменение (по времени t), удаление — запись d = true («надгробие»).
   Каждое пространство (пара или один человек) — свой набор единиц и свой счётчик seq. */
'use strict';

const MAX_IN = 300;        // единиц за один запрос
const PAGE = 400;          // единиц в ответе
const MAX_V = 64 * 1024;   // размер одного значения
const MAX_K = 300;         // длина ключа
const LEGACY_SPACE = 'main';   // пространство данных со времён «одной пары без регистрации»

/* Сколько данных может быть в одном пространстве (МБ). Обычной паре за год хватает 2–3 МБ. */
const spaceLimit = () => Math.max(1, Number(process.env.LC_SPACE_MB) || 20) * 1024 * 1024;

/* Входящие единицы: проверка и нормализация. t не может быть «из будущего» (кривые часы телефона).
   dropped (необязательный массив) — сюда кладутся ключи, которые сервер не принял: слишком большое значение,
   слишком длинный ключ, сверх MAX_IN за запрос. Телефон не должен считать их синхронизированными. */
function cleanIn(units, now, dropped) {
  const map = new Map(), drop = new Set(), list = Array.isArray(units) ? units : [];
  list.forEach((u, i) => {
    if (!u || typeof u.k !== 'string' || !u.k) return;
    const skip = () => { if (!map.has(u.k)) drop.add(u.k); };
    if (i >= MAX_IN || u.k.length > MAX_K) return skip();
    const d = !!u.d, v = d ? '' : (typeof u.v === 'string' ? u.v : JSON.stringify(u.v === undefined ? null : u.v));
    if (v.length > MAX_V) return skip();
    const t = Math.max(1, Math.min(Math.floor(Number(u.t) || 1), now));
    map.set(u.k, { k: u.k, v, d, t }); drop.delete(u.k);
  });
  if (Array.isArray(dropped)) dropped.push(...drop);
  return [...map.values()];
}

/* Решение по пачке: что записать, что отклонить (на сервере новее), что не влезло в лимит пространства.
   have — Map(k → {t, seq, sz}) текущих версий; seq и bytes — счётчики пространства. Возвращает новые строки и счётчики. */
function plan(inc, have, seq, bytes, limit) {
  const out = { accepted: [], rejected: [], dropped: [], old: [], log: [], units: [], seq, bytes, full: false };
  for (const u of inc) {
    const h = have.get(u.k);
    if (h && h.t >= u.t) { out.rejected.push(u.k); continue; }       // на сервере новее или так же — оставляем
    const sz = u.d ? 0 : u.v.length + u.k.length, was = h ? h.sz || 0 : 0;
    if (sz > was && out.bytes - was + sz > limit) { out.dropped.push(u.k); out.full = true; continue; }   // растёт сверх лимита — не берём (удалять и уменьшать можно)
    out.bytes += sz - was; out.seq++;
    if (h) out.old.push(h.seq);
    out.log.push({ seq: out.seq, k: u.k, v: u.v, d: u.d, t: u.t });
    out.units.push({ k: u.k, t: u.t, seq: out.seq, sz });
    out.accepted.push(u.k);
  }
  return out;
}

const outUnit = r => ({ k: r.k, v: r.d ? null : r.v, d: !!r.d, t: Number(r.t), s: Number(r.seq) });

/* Ключ, следующий за всеми ключами с префиксом p (для выборки диапазона) */
const prefixEnd = p => p.slice(0, -1) + String.fromCharCode(p.charCodeAt(p.length - 1) + 1);

module.exports = { MAX_IN, PAGE, MAX_V, MAX_K, LEGACY_SPACE, spaceLimit, cleanIn, plan, outUnit, prefixEnd };

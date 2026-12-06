/* Ленивый тренер — анимированные схемы упражнений.
   Человечек на SVG: позы задаются углами суставов (прямая кинематика), опорные руки и ноги — точками
   (обратная кинематика), между ключевыми позами — плавная интерполяция. Без библиотек.
   Координаты: x вправо, y вниз, пол — y = 0. Углы в градусах: 0 — вправо, 90 — вниз, −90 — вверх.
   Вид «side» — сбоку (лицом вправо, дальние рука/нога бледнее), «front» — анфас, «top» — сверху. */
'use strict';

const FL = { T: 34, SH: 31, NK: 10, HR: 7, UA: 16, FA: 15, TH: 23, SN: 22, FT: 8, SW: 11, HW: 7 };
const F0 = -2;                                   // высота голеностопа/кисти над полом
const _rad = a => a * Math.PI / 180;
const _at = (p, a, l) => [p[0] + Math.cos(_rad(a)) * l, p[1] + Math.sin(_rad(a)) * l];
const _ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;

/* Двухзвенная обратная кинематика: от корня A к цели B, s — сторона сгиба (±1) */
function _ik(A, B, l1, l2, s) {
  const dx = B[0] - A[0], dy = B[1] - A[1], base = Math.atan2(dy, dx);
  let d = Math.hypot(dx, dy);
  if (d >= l1 + l2 - 1e-6) { const J = [A[0] + Math.cos(base) * l1, A[1] + Math.sin(base) * l1]; return [J, [A[0] + Math.cos(base) * (l1 + l2), A[1] + Math.sin(base) * (l1 + l2)]]; }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-6);
  const al = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const a = base + s * al;
  return [[A[0] + Math.cos(a) * l1, A[1] + Math.sin(a) * l1], [B[0], B[1]]];
}
/* Конечность: [угол1, угол2(, стопа)] | {a:[угол1, угол2], k, ft} | {ik:[x, y], s, k, ft}
   k — укорачивание в проекции (звено смотрит на зрителя): число или [k1, k2] отдельно для бедра/плеча и голени/предплечья */
function _limb(root, spec, l1, l2, defS) {
  if (!spec) return [root, root];
  if (Array.isArray(spec)) { const J = _at(root, spec[0], l1); return [J, _at(J, spec[1], l2)]; }
  const k = spec.k ?? 1, k1 = Array.isArray(k) ? k[0] : k, k2 = Array.isArray(k) ? k[1] : k;
  if (spec.a) { const J = _at(root, spec.a[0], l1 * k1); return [J, _at(J, spec.a[1], l2 * k2)]; }
  return _ik(root, spec.ik, l1 * k1, l2 * k2, spec.s ?? defS);
}
function _footAng(spec, K, A) {
  if (spec && !Array.isArray(spec) && spec.ft != null) return spec.ft;
  if (Array.isArray(spec) && spec[2] != null) return spec[2];
  return _ang(K, A) - 90;
}

function _solveSide(P) {
  const j = { P: P.p };
  j.N = _at(P.p, P.t, FL.T); j.S = _at(P.p, P.t, FL.SH); j.H = _at(j.N, P.h ?? P.t, FL.NK);
  [j.E1, j.W1] = _limb(j.S, P.a1, FL.UA, FL.FA, 1);
  [j.E2, j.W2] = _limb(j.S, P.a2 || P.a1, FL.UA, FL.FA, 1);
  [j.K1, j.A1] = _limb(j.P, P.l1, FL.TH, FL.SN, -1);
  [j.K2, j.A2] = _limb(j.P, P.l2 || P.l1, FL.TH, FL.SN, -1);
  j.T1 = _at(j.A1, _footAng(P.l1, j.K1, j.A1), FL.FT);
  j.T2 = _at(j.A2, _footAng(P.l2 || P.l1, j.K2, j.A2), FL.FT);
  const mid = [(j.P[0] + j.N[0]) / 2, (j.P[1] + j.N[1]) / 2];
  j.C = _at(mid, P.t + 90, P.c || 0);              // изгиб спины (кошка-корова, ролл)
  return j;
}
function _solveFront(P) {
  const t = P.t ?? -90, j = { P: P.p };
  j.N = _at(P.p, t, P.tl ?? FL.T); j.H = _at(j.N, P.h ?? t, FL.NK);
  const sb = _at(j.N, t + 180, 3);
  j.SL = _at(sb, t - 90, FL.SW); j.SR = _at(sb, t + 90, FL.SW);
  j.HL = _at(P.p, t - 90, FL.HW); j.HR = _at(P.p, t + 90, FL.HW);
  [j.EL, j.WL] = _limb(j.SL, P.aL, FL.UA, FL.FA, 1);
  [j.ER, j.WR] = _limb(j.SR, P.aR, FL.UA, FL.FA, -1);
  [j.KL, j.AL] = _limb(j.HL, P.lL, FL.TH, FL.SN, 1);
  [j.KR, j.AR] = _limb(j.HR, P.lR, FL.TH, FL.SN, -1);
  j.TL = _at(j.AL, t - 90, 5); j.TR = _at(j.AR, t + 90, 5);
  return j;
}
const _solve = (spec, P) => (spec.view || 'side') === 'side' ? _solveSide(P) : _solveFront(P);

function _lerp(a, b, t) {
  if (typeof a === 'number') return typeof b === 'number' ? a + (b - a) * t : a;
  if (Array.isArray(a)) return a.map((x, i) => _lerp(x, Array.isArray(b) ? b[i] : undefined, t));
  if (a && typeof a === 'object') {
    const o = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b || {})])) o[k] = !(k in a) ? b[k] : (b && k in b) ? _lerp(a[k], b[k], t) : a[k];
    return o;
  }
  return a;
}

/* ============================ библиотека поз ============================ */
const _stand = o => Object.assign({ p: [0, -47], t: -90, h: -90, c: 0, a1: [90, 90], a2: [88, 88], l1: { ik: [3, F0] }, l2: { ik: [0, F0] } }, o);
const _standF = o => Object.assign({ p: [0, -47], t: -90, h: -90, aL: [97, 95], aR: [83, 85], lL: { ik: [-9, F0] }, lR: { ik: [9, F0] } }, o);
const _plank = (F, th, o) => Object.assign({ p: _at(F, th, FL.TH + FL.SN), t: th, h: th - 4, c: 0, l1: { ik: F }, l2: { ik: [F[0] - 2, F[1]] } }, o);
const _kneel = (K, th, o) => Object.assign({ p: _at(K, th, FL.TH), t: th, h: th - 4, c: 0, l1: [th + 180, 188, 188], l2: [th + 180, 190, 190] }, o);
const _supine = o => Object.assign({ p: [0, -6], t: 180, h: 181, c: 0, a1: [6, 0], a2: [8, 0], l1: { ik: [24, F0] }, l2: { ik: [21, F0] } }, o);
const _quad = o => Object.assign({ p: [0, -25], t: -11, h: -15, c: 0, a1: { ik: [31, F0] }, a2: { ik: [28, F0] }, l1: [90, 180, 180], l2: [92, 180, 180] }, o);
const _push = (F, th, H) => _plank(F, th, { a1: { ik: H }, a2: { ik: [H[0] - 2, H[1]] } });
const _kpush = (K, th, H) => _kneel(K, th, { a1: { ik: H }, a2: { ik: [H[0] - 2, H[1]] } });
const DB = [['db', 'W1'], ['db', 'W2']], DBF = [['db', 'WL'], ['db', 'WR']];

/* отжимания */
const _puWall = { keys: [_push([-30, F0], -66.75, [30, -71]), _push([-30, F0], -58, [30, -71])].map(P => Object.assign(P, { l1: { ...P.l1, ft: 14 }, l2: { ...P.l2, ft: 14 } })), durs: [1.1, 0.8], hold: [0.25, 0.15], props: [{ wall: 32 }] };
const _puIncline = { keys: [_push([-46, -8], -33, [14, -18]), _push([-46, -8], -17, [14, -18])], durs: [1.2, 0.8], hold: [0.25, 0.15], props: [{ sofa: [4, 42, -18] }] };
const _puKnee = { keys: [_kpush([-12, -4], -40, [29, -6]), _kpush([-12, -4], -14, [29, -6])], durs: [1.2, 0.8], hold: [0.25, 0.15], props: [{ handles: [29] }] };
const _puClassic = { keys: [_push([-40, -8], -22.4, [30, -6]), _push([-40, -8], -6, [30, -6])], durs: [1.1, 0.8], hold: [0.25, 0.15], props: [{ handles: [30] }] };
const _puDecline = { keys: [_push([-44, -24], -9.8, [31, -6]), _push([-44, -24], 6, [31, -6])], durs: [1.1, 0.8], hold: [0.25, 0.15], props: [{ sofa: [-74, -38, -18] }, { handles: [31] }] };
const _slow = (s, down = 2.8) => Object.assign({}, s, { durs: [down, s.durs[1]] });
const _tm = (s, o) => Object.assign({}, s, o);   // та же схема с другим темпом/паузами
/* «полтора повтора» из схемы с двумя позами: туда, наполовину обратно, снова туда, полностью обратно */
const _half = s => {
  const [a, b] = s.keys, d = s.durs, h = s.hold || [0, 0];
  return Object.assign({}, s, { keys: [a, b, _lerp(b, a, 0.5), b], durs: [d[0], d[1] / 2, d[0] / 2, d[1]], hold: [h[0], 0.1, 0.1, h[1]] });
};
/* отжимание с колен через обратную кинематику ног — чтобы плавно переходить из классических в «добивку с колен» */
function _kpushIK(K, th, H) {
  const p = _at(K, th, FL.TH), A = _at(K, 190, FL.SN);
  const miss = s => { const J = _ik(p, A, FL.TH, FL.SN, s)[0]; return Math.hypot(J[0] - K[0], J[1] - K[1]); };
  const s = miss(1) < miss(-1) ? 1 : -1;
  return { p, t: th, h: th - 4, c: 0, l1: { ik: A, s, ft: 190 }, l2: { ik: [A[0] - 2, A[1]], s, ft: 190 }, a1: { ik: H }, a2: { ik: [H[0] - 2, H[1]] } };
}
const _H4 = [30, -6], _cUp = _push([-40, -8], -22.4, _H4), _cDn = _push([-40, -8], -6, _H4), _kUp = _kpushIK([-12, -4], -40, _H4), _kDn = _kpushIK([-12, -4], -14, _H4);
const _puFinish = { keys: [_cUp, _cDn, _cUp, _kUp, _kDn, _kUp], durs: [1, 0.7, 0.6, 0.9, 0.6, 0.6], hold: [0.2, 0.1, 0.3, 0.2, 0.1, 0.4], props: [{ handles: [30] }] };

/* приседания и выпады */
const _sqUp = o => _stand(Object.assign({ p: [-1, -47], t: -88, h: -86 }, o));
const _sqDn = o => _stand(Object.assign({ p: [-22, -26], t: -58, h: -40 }, o));
const _sq = (props, goblet, pause) => ({
  keys: goblet ? [_sqUp({ a1: [75, -70], a2: [78, -68] }), _sqDn({ a1: [48, -82], a2: [50, -80] })] : [_sqUp({ a1: [90, 90], a2: [88, 88] }), _sqDn({ a1: [6, 6], a2: [8, 8] })],
  durs: [1.3, 0.9], hold: [0.25, pause || 0.15], props: props || [], dyn: goblet ? [['db', 'W1']] : []
});
/* сумо: руки перед собой — ладони сложены у груди; с гантелью — кисти внизу, гантель висит между ног */
const _sumo = (y, chest) => _standF({ p: [0, y], lL: { ik: [-24, F0] }, lR: { ik: [24, F0] },
  aL: { ik: chest ? [-1.5, y - 23] : [-2, y + 2], s: 1 }, aR: { ik: chest ? [1.5, y - 23] : [2, y + 2], s: -1 } });
const _sumoS = (chest, dyn) => ({ view: 'front', keys: [_sumo(-43, chest), _sumo(-28, chest)], durs: [1.3, 1], hold: [0.2, 0.3], dyn: dyn || [] });
const _lu0 = _stand({ p: [8, -47], t: -88, h: -88, l1: { ik: [10, F0], ft: 0 }, l2: { ik: [6, F0], ft: 0 } });
const _lu1 = _stand({ p: [5, -46], t: -86, h: -86, l1: { ik: [10, F0], ft: 0 }, l2: { ik: [-12, -12], ft: 30 } });
const _lu2 = _stand({ p: [-2, -26], t: -80, h: -82, l1: { ik: [10, F0], ft: 0 }, l2: { ik: [-30, -6], ft: 40 } });
/* обратные выпады попеременно: сначала шагает дальняя нога, потом ближняя; wall — ближняя рука на стене впереди */
const _lunge = (dyn, wall) => {
  const sw = P => Object.assign({}, P, { l1: P.l2, l2: P.l1 }), hand = P => wall ? Object.assign({}, P, { a1: { ik: [31, -60] } }) : P;
  return {
    keys: [_lu0, _lu1, _lu2, _lu1, _lu0, sw(_lu1), sw(_lu2), sw(_lu1)].map(hand),
    durs: [0.5, 0.8, 0.9, 0.5, 0.5, 0.8, 0.9, 0.5], hold: [0.3, 0, 0.3, 0, 0.3, 0, 0.3, 0],
    props: wall ? [{ wall: 34 }] : [], dyn: dyn || []
  };
};
const _bul = (x, y) => _stand({ p: [x, y], t: -84, h: -84, l1: { ik: [12, F0], ft: 0 }, l2: { ik: [-34, -24], ft: 180 } });
const _bulg = dyn => ({ keys: [_bul(-6, -44), _bul(-10, -24)], durs: [1.2, 0.9], hold: [0.25, 0.2], props: [{ sofa: [-62, -28, -20] }], dyn: dyn || [] });

/* тяга и мост */
const _rdlUp = o => _stand(Object.assign({ p: [0, -46], t: -88, h: -86 }, o));
/* внизу гантели у колен: руки чуть назад, к ногам («скользят по бёдрам»), а не висят далеко впереди */
const _rdlDn = o => _stand(Object.assign({ p: [-15, -42], t: -22, h: -14, a1: [104, 104], a2: [102, 102] }, o));
const _rdl = slow => ({ keys: [_rdlUp(), _rdlDn()], durs: [slow ? 3 : 1.4, 1.1], hold: [0.2, 0.3], dyn: DB });
const _rdl1 = slow => ({ keys: [_rdlUp({ l2: [90, 90, 0] }), _rdlDn({ p: [-12, -45], t: -14, h: -5, a1: [90, 90], a2: [88, 88], l2: [168, 170, -102] })], durs: [slow ? 3 : 1.5, 1.2], hold: [0.2, 0.4], dyn: [['db', 'W1']] });
const _br = (up, o) => _supine(Object.assign(up ? { p: [4, -27], t: 150, h: 176, a1: [30, 5], a2: [32, 6] } : { p: [0, -6], t: 180, h: 182, a1: [6, 0], a2: [8, 0] }, o));
const _bridge = (o, extra) => Object.assign({ keys: [_br(0, o), _br(1, o)], durs: [1, 1.2], hold: [0.2, 1] }, extra || {});
/* мост с гантелями: руки придерживают их на тазу */
const _brDB = up => { const P = _br(up); return Object.assign(P, { a1: { ik: [P.p[0] - 2, P.p[1] - 4] }, a2: { ik: [P.p[0] - 4, P.p[1] - 4] } }); };
const _ht = (up, o) => _supine(Object.assign(up ? { p: [2, -25], t: 182, h: 178, a1: { ik: [0, -29] }, a2: { ik: [2, -29] } } : { p: [-2, -9], t: 205, h: 186, a1: { ik: [-4, -13] }, a2: { ik: [-2, -13] } }, o));
const _thrust = o => ({ keys: [_ht(0, o), _ht(1, o)], durs: [1, 1.2], hold: [0.2, 1], props: [{ sofa: [-64, -26, -16] }], dyn: [['dbP']] });

/* пресс, планки */
const _dbug = o => _supine(Object.assign({ a1: [-90, -90], a2: [-92, -92], l1: [-90, 0, -90], l2: [-88, 2, -90] }, o));
const _ext = [-6, -6, -96], _arm = [-178, -178];
const _deadbug = (opp, dyn, slow) => ({
  keys: [_dbug(), _dbug(opp ? { l1: _ext, a2: _arm } : { l1: _ext }), _dbug(), _dbug(opp ? { l2: _ext, a1: _arm } : { l2: _ext })],
  durs: slow ? [2.5, 1, 2.5, 1] : [1.1, 1.1, 1.1, 1.1], hold: [0.2, 0.4, 0.2, 0.4], dyn: dyn || []
});
/* боковая планка (анфас): нижнее плечо неподвижно — локоть под ним, корпус поворачивается вокруг плеча.
   t — наклон корпуса (больше — таз ниже); knees — с колен: бёдра до колен на полу, голени уходят назад (укорочены) */
const _spSh = [-35, -19.2];
const _sp = (t, knees) => {
  const p = _at(_at(_spSh, t + 180, FL.SH), t + 90, FL.SW), aim = (side, T) => { const a = _ang(_at(p, t + side, FL.HW), T); return [a, a]; };   // прямая нога к стопе
  return { p, t, h: t, aL: [92, 180], aR: [-90, -90],
    lL: knees ? { a: [28.6, -50], k: [1, 0.4] } : aim(-90, [40, -4.5]), lR: knees ? { a: [52, -50], k: [1, 0.4] } : aim(90, [43, -10.5]) };
};
const _ytw = (aL, aR) => ({ p: [-12, 0], t: 0, h: 0, aL, aR, lL: [184, 184], lR: [176, 176] });
/* отведение ноги лёжа на боку (анфас): голова на ладони, нижняя нога согнута в колене (колено вперёд-вниз, стопа назад),
   верхняя — прямая, поднимается от бедра; внизу не ложится, а остаётся над нижней ногой */
const _abdLow = { a: [15, -36], k: [0.67, 0.62] };
const _abd = (top, o) => Object.assign({ p: [12, -13], t: 180, h: 180, aL: [180, -90], aR: [4, 6], lL: _abdLow, lR: top }, o);
const _abdIK = (x, y, s, k) => ({ ik: [x, y], s, k });   // верхняя нога в «ракушке»: стопа в точке, s — колено вниз (1) или вверх (−1)
const _rf = up => _standF({ p: [0, -43], tl: 20, lL: { ik: [-9, F0] }, lR: { ik: [9, F0] }, aL: up ? [176, 172] : [93, 93], aR: up ? [4, 8] : [87, 87] });
const _pa = k => _standF({ aL: { a: [180, 180], k }, aR: { a: [0, 0], k } });
const _paD = up => _standF({ aL: { a: up ? [215, 215] : [145, 145], k: 1 }, aR: { a: up ? [35, 35] : [-35, -35], k: 1 } });   // по диагонали
const _st = down => _stand({ p: [0, -50], t: -82, h: -80, l1: { ik: [4, down ? -7 : -16] }, l2: { ik: [1, down ? -16 : -7] }, a1: down ? [65, -5] : [115, 75], a2: down ? [115, 75] : [65, -5] });
const _sup = (lift, o) => Object.assign({ p: [-4, -5], t: lift ? -14 : 0, h: lift ? -16 : -8, c: 0, a1: lift ? [-18, -18] : [0, 0], a2: lift ? [-16, -16] : [2, 2], l1: lift ? [190, 192, 192] : [180, 180, 180], l2: lift ? [188, 190, 190] : [178, 178, 178] }, o);
const _swim = side => _sup(0, side === 1 ? { a1: [-20, -20], l2: [190, 192, 192] } : { a2: [-20, -20], l1: [190, 192, 192] });
/* обратные скручивания: пятки касаются пола → колени к груди (таз на полу) / с отрывом таза / стопы к потолку */
const _rcDn = _supine({ l1: [-40, 54, -60], l2: [-38, 56, -58] });
const _rcIn = _supine({ h: 184, l1: [-112, -4, -86], l2: [-110, -2, -84] });
const _rcUp = _supine({ p: [2, -12], t: 170, h: 184, l1: [-122, -12, -102], l2: [-120, -10, -100] });
const _rcTop = _supine({ p: [3, -14], t: 166, h: 184, l1: [-93, -93, -3], l2: [-91, -91, -1] });

/* четвереньки: нога через проекцию (k), чтобы показать «гидрант» — колено в сторону, к зрителю */
const _qLeg = (a, k, ft) => ({ a, k, ft });
const _quadE = o => _quad(Object.assign({ t: 13, h: 4, a1: [90, 0], a2: [92, 2] }, o));   // с локтей
/* шея: подбородок назад лёжа на спине (голова чуть отрывается) и на животе (лоб на полу) */
const _ctSup = lift => _supine({ h: lift ? 201 : 182 });
const _ctPro = lift => _sup(0, { h: lift ? -30 : -10, a1: [176, 180], a2: [178, 180] });
/* ангел лёжа на полу: вид сверху, колени согнуты (ноги в проекции короче) */
const _waTop = (aL, aR) => ({ p: [-12, 0], t: 0, h: 0, aL, aR, lL: { a: [184, 184], k: 0.72 }, lR: { a: [176, 176], k: 0.72 } });
/* раскатка на ролле: таз приподнят, спина касается ролла на расстоянии d от таза; руки за головой */
const _roll = (d, t) => ({ p: _at([-14, -20.5], t + 180, d), t, h: t + 8, c: 0, a1: [t - 260, t - 38], a2: [t - 262, t - 40], l1: { ik: [34, F0] }, l2: { ik: [31, F0] } });
/* наклоны «гуд морнинг»: руки на поясе (локти назад) */
const _hinge = o => { const P = _stand(o), w = _at(P.p, P.t, 6); return Object.assign(P, { a1: { ik: [w[0] + 1, w[1]], s: 1 }, a2: { ik: [w[0] - 1, w[1]], s: 1 } }); };
/* тяга одной рукой с опорой: дальние колено и рука на диване, ближняя нога на полу, ближняя рука тянет гантель */
const _rowS = up => ({ p: [-8, -43.5], t: -14, h: -8, c: 0, a1: up ? [196, 96] : [92, 92], a2: { ik: [32, -20] }, l1: { ik: [-14, F0], ft: 0 }, l2: [90, 180, 180] });
const _rowOne = extra => Object.assign({ keys: [_rowS(0), _rowS(1)], durs: [0.8, 1.3], hold: [0.2, 1], props: [{ sofa: [-32, 36, -18] }], dyn: [['db', 'W1']] }, extra || {});
/* тяга резинки сидя */
const _brw = (pull, o) => Object.assign(pull ? { p: [0, -7], t: -92, h: -90, c: 0, l1: [2, 0, -80], l2: [3, 0, -80], a1: [115, 0], a2: [118, 2] }
  : { p: [0, -7], t: -84, h: -80, c: 0, l1: [2, 0, -80], l2: [3, 0, -80], a1: [25, 10], a2: [27, 12] }, o);
const _brwSpec = (k0, k1, extra) => Object.assign({ keys: [k0, k1], durs: [0.8, 1.2], hold: [0.15, 0.5], dyn: [['band', 'W1', 'T1'], ['band', 'W2', 'T2']] }, extra || {});

const FIG = {
  march: { keys: [_stand({ a1: [118, 95], a2: [62, -5], l1: [6, 96, 6], l2: [90, 90, 0] }), _stand({ a1: [62, -5], a2: [118, 95], l1: [90, 90, 0], l2: [6, 96, 6] })], durs: [0.55, 0.55] },
  /* большие круги руками: вперёд, затем назад */
  armcircles: { keys: [90, 0, -90, -180, -270, -180, -90, 0].map(a => _stand({ a1: [a, a], a2: [a + 8, a + 8] })), durs: [0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45] },
  catcow: { keys: [_quad({ c: 5, h: -32 }), _quad({ c: -7, h: 62 })], durs: [1.5, 1.5], hold: [0.3, 0.3] },
  hinge: { keys: [_hinge(), _hinge({ p: [-12, -43], t: -18, h: -10 })], durs: [1.2, 1.2], hold: [0.3, 0.3] },
  chintuck: { byLevel: {
    1: { keys: [_stand({ h: -52 }), _stand({ h: -82 })], durs: [0.9, 0.9], hold: [0.5, 3], props: [{ wall: -6 }] },
    2: { keys: [_ctSup(0), _ctSup(1)], durs: [0.9, 0.9], hold: [0.5, 3] },
    3: { keys: [_ctSup(0), _ctSup(1)], durs: [0.9, 0.9], hold: [0.5, 5] },
    4: { keys: [_ctPro(0), _ctPro(1)], durs: [0.9, 0.9], hold: [0.5, 3] }
  } },
  latraise: { byLevel: (() => {
    const s = { view: 'front', keys: [_standF(), _standF({ aL: [182, 178], aR: [-2, 2] })], durs: [1.1, 1.4], hold: [0.2, 0.5], dyn: DBF };
    return { 1: s, 3: _tm(s, { hold: [0.2, 1] }), 4: s };
  })() },
  reversefly: { byLevel: (() => {
    const s = { view: 'front', keys: [_rf(0), _rf(1)], durs: [1, 1.3], hold: [0.2, 0.5], dyn: DBF };
    return { 1: s, 3: _tm(s, { hold: [0.2, 2] }), 4: s };
  })() },
  pullapart: { byLevel: (() => {
    const s = { view: 'front', keys: [_pa(-0.28), _pa(1)], durs: [0.9, 1.2], hold: [0.2, 0.5], dyn: [['band', 'WL', 'WR']] };
    return { 1: s, 3: _tm(s, { hold: [0.2, 2] }),
      4: { view: 'front', keys: [_pa(-0.28), _paD(1), _pa(-0.28), _paD(0)], durs: [0.9, 1.2, 0.9, 1.2], hold: [0.2, 0.5, 0.2, 0.5], dyn: [['band', 'WL', 'WR']] } };
  })() },
  ytw: { byLevel: (() => {
    const s = { view: 'top', keys: [_ytw([-35, -35], [35, 35]), _ytw([-90, -90], [90, 90]), _ytw([-128, -62], [128, 62])], durs: [0.8, 0.8, 0.9], hold: [0.6, 0.6, 0.6], props: [{ mat: true }] };
    return { 1: s, 4: _tm(s, { hold: [2, 2, 2] }) };
  })() },
  wallangel: { byLevel: (() => {
    const s = { view: 'front', keys: [_standF({ aL: [172, -88], aR: [8, -92] }), _standF({ aL: [238, -116], aR: [-58, -64] })], durs: [1.4, 1.4], hold: [0.3, 0.3], props: [{ panel: true }] };
    return {
      1: { view: 'top', keys: [_waTop([262, 2], [98, -2]), _waTop([328, -26], [32, 26])], durs: [1.4, 1.4], hold: [0.3, 0.3] },
      2: s, 3: _tm(s, { durs: [4, 4] })
    };
  })() },
  thoracic: { byLevel: {
    1: { keys: [_roll(14, 186), _roll(27, 190)], durs: [1.8, 1.8], hold: [0.3, 0.3], props: [{ roller: [-14, -9, 8] }] },
    2: {
      keys: [{ p: [12, -6], t: 200.6, h: 205, c: 5, a1: [-60, 162], a2: [-62, 160], l1: { ik: [40, F0] }, l2: { ik: [37, F0] } },
        { p: [12, -6], t: 186.3, h: 160, c: 18, a1: [-70, 135], a2: [-72, 133], l1: { ik: [40, F0] }, l2: { ik: [37, F0] } }],
      durs: [1.6, 1.6], hold: [0.3, 0.8], props: [{ roller: [-14, -9, 8] }]
    }
  } },
  superman: { byLevel: {
    1: { keys: [_sup(0), _sup(1)], durs: [0.9, 1.2], hold: [0.3, 0.7] },
    2: { keys: [_sup(0), _swim(1), _sup(0), _swim(2)], durs: [0.7, 0.7, 0.7, 0.7], hold: [0.1, 0.4, 0.1, 0.4] },
    3: { keys: [_sup(0), _swim(1), _sup(0), _swim(2)], durs: [0.7, 0.7, 0.7, 0.7], hold: [0.1, 0.4, 0.1, 0.4], dyn: DB },
    4: { keys: [_sup(0), _sup(1)], durs: [0.9, 1.2], hold: [0.3, 3] }
  } },
  stretch: { view: 'front', keys: [_standF({ aL: [100, 96], aR: [80, 84] }), _standF({ h: -118, aL: [100, 96], aR: [80, 84] }), _standF({ aL: [100, 96], aR: [80, 84] }), _standF({ h: -62, aL: [100, 96], aR: [80, 84] })], durs: [1, 1, 1, 1], hold: [0, 1.2, 0, 1.2] },

  pushup: { byLevel: { 1: _puWall, 2: _puIncline, 3: _puKnee, 4: _puFinish, 5: _puClassic, 6: _slow(_puClassic), 7: _puDecline, 8: _slow(_puDecline) } },
  row: { byLevel: {
    1: { keys: [_stand({ p: [-12, -43], t: -42, h: -32, a1: [92, 92], a2: [88, 88] }), _stand({ p: [-12, -43], t: -42, h: -32, a1: [196, 96], a2: [192, 92] })], durs: [0.8, 1.3], hold: [0.2, 0.5], dyn: DB },
    3: _rowOne(), 4: _rowOne({ durs: [0.8, 3] }), 5: _half(_rowOne({ hold: [0.2, 0.3] }))
  } },
  bandrow: { byLevel: {
    1: _brwSpec(_brw(0), _brw(1)),
    2: _brwSpec(_brw(0), _brw(1), { hold: [0.15, 2] }),
    3: _brwSpec(_brw(0, { a1: { a: [15, 5], k: 1 }, a2: { a: [17, 7], k: 1 } }), _brw(1, { t: -90, h: -88, a1: { a: [165, 0], k: 0.55 }, a2: { a: [167, 2], k: 0.55 } })),
    4: _brwSpec(_brw(0), _brw(1, { a2: [27, 12] }))
  } },

  squat: { byLevel: { 1: _sq([{ sofa: [-60, -26, -22] }]), 2: _sq(), 3: _sq(null, true), 5: _sq(null, true, 2), 6: _half(_sq(null, true)) } },
  sumo: { byLevel: {
    1: _sumoS(true), 2: _sumoS(false, [['dbv', 'WL', 'WR']]),
    4: _tm(_sumoS(false, [['dbv', 'WL', 'WR']]), { hold: [0.2, 3] }), 5: _half(_sumoS(false, [['dbv', 'WL', 'WR']]))
  } },
  lunge: { byLevel: { 1: _lunge(null, true), 2: _lunge(), 3: _lunge(DB), 5: _bulg(), 6: _bulg(DB) } },
  rdl: { byLevel: { 1: _rdl(), 3: _rdl(true), 4: _rdl1(), 5: _rdl1(true) } },
  bridge: { byLevel: {
    1: _bridge(), 2: { keys: [_brDB(0), _brDB(1)], durs: [1, 1.2], hold: [0.2, 1], dyn: [['dbP']] }, 3: { keys: [_brDB(0), _brDB(1)], durs: [1, 1.2], hold: [0.2, 3], dyn: [['dbP']] },
    4: _bridge({ l2: [-62, -62, -150] }), 5: _thrust(), 6: _thrust({ l2: [-40, -40, -130] })
  } },
  abduction: { byLevel: {
    1: { view: 'front', keys: [_abd([6, 6]), _abd([-24, -24])], durs: [1, 1.3], hold: [0.1, 0.6] },
    /* ракушка: колени вместе → верхнее колено раскрывается (стопы вместе) → нога выпрямляется вверх → опускается → сгибается */
    2: { view: 'front', keys: [_abd(_abdIK(37.5, -14.8, 1, [0.84, 0.61])), _abd(_abdIK(37.5, -14.8, -1, [0.74, 1])), _abd(_abdIK(54, -38.7, -1, [1, 1])), _abd(_abdIK(57.7, -15.2, 1, [1, 1]))],
      durs: [0.9, 0.9, 1, 0.8], hold: [0.2, 0.4, 0.5, 0.1] },
    3: { view: 'front', keys: [_abd([6, 6]), _abd([-24, -24])], durs: [1, 1.3], hold: [0.1, 2] },
    /* на четвереньках: гидрант (колено в сторону — к зрителю, бедро в проекции короткое), затем нога выпрямляется назад */
    4: { keys: [_quad({ h: -10, l1: _qLeg([90, 180], [1, 1], 180) }), _quad({ h: -10, l1: _qLeg([95, 180], [0.22, 1], 180) }), _quad({ h: -10, l1: _qLeg([183, 183], [1, 1], 93) })],
      durs: [0.9, 1, 1], hold: [0.1, 0.5, 0.5] }
  } },
  donkey: { byLevel: (() => {
    const s = { keys: [_quad({ h: -10 }), _quad({ h: -10, l1: [192, 268, 180] })], durs: [0.8, 1], hold: [0.1, 0.5] };
    return { 1: s, 2: _tm(s, { hold: [0.1, 2] }), 3: _tm(s, { dyn: [['db', 'K1']] }),
      4: { keys: [_quadE(), _quadE({ l1: [192, 268, 180] })], durs: [0.8, 3], hold: [0.1, 0.5] } };
  })() },

  deadbug: { byLevel: { 1: _deadbug(false), 2: _deadbug(true), 3: _deadbug(false, [['db', 'W1']]), 4: _deadbug(true, null, true) } },
  plank: { byLevel: {
    1: { keys: [_kneel([-8, -4], -18.3, { a1: [90, 0], a2: [92, 2] }), _kneel([-8, -4], -17.4, { a1: [90, 0], a2: [92, 2] })], durs: [1.6, 1.6] },
    2: { keys: [_plank([-40, -8], -9.85, { a1: [90, 0], a2: [92, 2] }), _plank([-40, -8], -9.2, { a1: [90, 0], a2: [92, 2] })], durs: [1.6, 1.6] },
    3: { keys: [_plank([-40, -8], -22.4, { a1: [90, 90], a2: { ik: [28, F0] } }), _plank([-40, -8], -22.4, { a1: [128, -12], a2: { ik: [28, F0] } })], durs: [0.6, 0.6], hold: [0.4, 0.3] },
    /* поочерёдно: ближняя нога, потом дальняя */
    4: { keys: [_plank([-40, -8], -9.85, { a1: [90, 0], a2: [92, 2] }), _plank([-40, -8], -9.85, { a1: [90, 0], a2: [92, 2], l1: { ik: [-40, -20] } }),
      _plank([-40, -8], -9.85, { a1: [90, 0], a2: [92, 2] }), _plank([-40, -8], -9.85, { a1: [90, 0], a2: [92, 2], l2: { ik: [-42, -20] } })], durs: [0.8, 0.8, 0.8, 0.8], hold: [0.4, 0.6, 0.4, 0.6] }
  } },
  revcrunch: { byLevel: {
    1: { keys: [_rcDn, _rcIn], durs: [1, 1.4], hold: [0.2, 0.4] },
    2: { keys: [_rcDn, _rcUp], durs: [1, 1.4], hold: [0.2, 0.4] },
    3: { keys: [_rcDn, _rcUp], durs: [1, 3], hold: [0.2, 1] },
    4: { keys: [_rcDn, _rcUp, _rcTop, _rcUp], durs: [1, 0.8, 0.9, 1.3], hold: [0.2, 0.1, 0.5, 0.1] }
  } },
  sideplank: { byLevel: {
    1: { view: 'front', keys: [_sp(197, true), _sp(196, true)], durs: [1.4, 1.4] },
    2: { view: 'front', keys: [_sp(200.4), _sp(199)], durs: [1.4, 1.4] },
    3: { view: 'front', keys: [_sp(200.4), _sp(213)], durs: [1.3, 1.1], hold: [0.3, 0.1] }
  } },
  stepper: { byLevel: (() => {
    const s = { keys: [_st(true), _st(false)], durs: [0.6, 0.6], props: [{ stepper: 2 }], dyn: [['pedal', 'A1'], ['pedal', 'A2']] };
    return { 1: s, 3: _tm(s, { dyn: [['pedal', 'A1'], ['pedal', 'A2'], ['db', 'W1'], ['db', 'W2']] }) };
  })() }
};

/* ============================ выбор схемы и время ============================ */
function figSpec(exId, lvl) {
  const f = FIG[exId]; if (!f) return null;
  if (!f.byLevel) return f;
  const ks = Object.keys(f.byLevel).map(Number).sort((a, b) => a - b);
  let pick = f.byLevel[ks[0]];
  for (const k of ks) if ((lvl || 1) >= k) pick = f.byLevel[k];
  return pick;
}
function _prep(s) {
  s._h = s.keys.map((_, i) => (s.hold || [])[i] || 0);
  s._d = s.keys.map((_, i) => (s.durs || [])[i] ?? 1);
  s._T = s._h.reduce((a, b) => a + b, 0) + s._d.reduce((a, b) => a + b, 0);
}
function _poseAt(s, sec) {
  const n = s.keys.length;
  if (n === 1 || !s._T) return s.keys[0];
  let t = ((sec % s._T) + s._T) % s._T;
  for (let i = 0; i < n; i++) {
    if (t < s._h[i]) return s.keys[i];
    t -= s._h[i];
    const d = s._d[i];
    if (t < d) return _lerp(s.keys[i], s.keys[(i + 1) % n], 0.5 - Math.cos(Math.PI * t / d) / 2);
    t -= d;
  }
  return s.keys[0];
}

/* ============================ рисование ============================ */
const _NS = 'http://www.w3.org/2000/svg';
function _el(parent, tag, attrs) { const e = document.createElementNS(_NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; }
const _pl = (...ps) => 'M' + ps.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
function _propBounds(props) {
  const pts = [];
  for (const p of props || []) {
    if (p.sofa) pts.push([p.sofa[0], p.sofa[2]], [p.sofa[1], 0]);
    if (p.wall != null) pts.push([p.wall - 2, -60]);
    if (p.roller) pts.push([p.roller[0] - p.roller[2], p.roller[1] - p.roller[2]], [p.roller[0] + p.roller[2], 0]);
    if (p.stepper != null) pts.push([p.stepper - 17, -6], [p.stepper + 17, 0]);
  }
  return pts;
}
function _mount(el) {
  const spec = figSpec(el.dataset.fex, +el.dataset.flv || 1);
  if (!spec) return null;
  if (spec._T == null) _prep(spec);
  const view = spec.view || 'side', col = el.dataset.fcol || 'var(--accent)';
  const pts = _propBounds(spec.props);
  for (let i = 0; i <= 48; i++) {
    const j = _solve(spec, _poseAt(spec, spec._T * i / 48));
    for (const k in j) if (Array.isArray(j[k]) && k !== 'C') pts.push(j[k]);
    pts.push([j.H[0] - FL.HR, j.H[1] - FL.HR], [j.H[0] + FL.HR, j.H[1] + FL.HR]);
  }
  let x0 = Math.min(...pts.map(p => p[0])) - 7, x1 = Math.max(...pts.map(p => p[0])) + 7;
  let y0 = Math.min(...pts.map(p => p[1])) - 7, y1 = view === 'top' ? Math.max(...pts.map(p => p[1])) + 7 : 5;
  let w = x1 - x0, h = y1 - y0;
  const R = 1.6;
  if (w / h < R) { const nw = h * R; x0 -= (nw - w) / 2; w = nw; } else { const nh = w / R; y0 -= view === 'top' ? (nh - h) / 2 : (nh - h); h = nh; }
  const svg = document.createElementNS(_NS, 'svg');
  svg.setAttribute('viewBox', `${x0.toFixed(1)} ${y0.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute('aria-hidden', 'true');
  const n = {};
  const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (view === 'top') _el(svg, 'rect', { x: x0 + 3, y: y0 + h * 0.12, width: w - 6, height: h * 0.76, rx: 8, fill: 'var(--surface-2)' });
  for (const p of spec.props || []) {
    if (p.panel) _el(svg, 'rect', { x: -34, y: y0 + 2, width: 68, height: -y0 - 2, rx: 3, fill: 'var(--surface-2)' });
    if (p.wall != null) _el(svg, 'line', { x1: p.wall, y1: y0, x2: p.wall, y2: 0, stroke: 'var(--axis)', 'stroke-width': 3 });
    if (p.sofa) _el(svg, 'rect', { x: p.sofa[0], y: p.sofa[2], width: p.sofa[1] - p.sofa[0], height: -p.sofa[2], rx: 3, fill: 'var(--surface-3)', stroke: 'var(--axis)', 'stroke-width': 1 });
    if (p.roller) { _el(svg, 'circle', { cx: p.roller[0], cy: p.roller[1], r: p.roller[2], fill: 'var(--surface-3)', stroke: 'var(--ink-3)', 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }); }
    if (p.handles) for (const x of p.handles) _el(svg, 'rect', { x: x - 5, y: -6, width: 10, height: 6, rx: 1.5, fill: 'var(--ink-3)' });
    if (p.stepper != null) _el(svg, 'rect', { x: p.stepper - 16, y: -5, width: 32, height: 5, rx: 2, fill: 'var(--surface-3)', stroke: 'var(--axis)', 'stroke-width': 1 });
  }
  if (view !== 'top') _el(svg, 'line', { x1: x0, y1: 1, x2: x0 + w, y2: 1, stroke: 'var(--axis)', 'stroke-width': 2 });
  const limb = (o = 1) => _el(svg, 'path', Object.assign({ stroke: col, 'stroke-width': 4.6, opacity: o }, line));
  if (view === 'side') {
    n.l2 = limb(0.38); n.a2 = limb(0.38);
    n.torso = _el(svg, 'path', Object.assign({ stroke: col, 'stroke-width': 6.5 }, line));
    n.head = _el(svg, 'circle', { r: FL.HR, fill: col });
    n.l1 = limb(); n.a1 = limb();
  } else {
    n.lL = limb(); n.lR = limb();
    n.torso = _el(svg, 'path', { fill: col, 'fill-opacity': 0.16, stroke: col, 'stroke-width': 3.2, 'stroke-linejoin': 'round' });
    n.neck = _el(svg, 'path', Object.assign({ stroke: col, 'stroke-width': 4 }, line));
    n.head = _el(svg, 'circle', { r: FL.HR, fill: col });
    n.aL = limb(); n.aR = limb();
  }
  n.dyn = (spec.dyn || []).map(d => {
    if (d[0] === 'band') return { d, e: _el(svg, 'line', { stroke: 'var(--good)', 'stroke-width': 2, 'stroke-linecap': 'round' }) };
    if (d[0] === 'pedal') return { d, e: _el(svg, 'rect', { width: 16, height: 3, rx: 1.5, fill: 'var(--ink-3)' }) };
    if (d[0] === 'dbv') return { d, e: _el(svg, 'rect', { width: 5, height: 14, rx: 2, fill: 'var(--ink-2)' }) };
    if (d[0] === 'dbP') return { d, e: _el(svg, 'rect', { width: 13, height: 5, rx: 2, fill: 'var(--ink-2)' }) };
    return { d, e: _el(svg, 'rect', { width: 10, height: 5, rx: 2, fill: 'var(--ink-2)' }) };
  });
  el.innerHTML = ''; el.appendChild(svg);
  return { el, spec, view, n, fkey: el.dataset.fkey != null ? +el.dataset.fkey : null };
}
function _draw(r, sec) {
  const s = r.spec, P = r.fkey != null ? s.keys[r.fkey] : _poseAt(s, sec), j = _solve(s, P), n = r.n;
  if (r.view === 'side') {
    n.l2.setAttribute('d', _pl(j.P, j.K2, j.A2, j.T2)); n.a2.setAttribute('d', _pl(j.S, j.E2, j.W2));
    n.torso.setAttribute('d', `M${j.P[0].toFixed(1)} ${j.P[1].toFixed(1)}Q${j.C[0].toFixed(1)} ${j.C[1].toFixed(1)} ${j.N[0].toFixed(1)} ${j.N[1].toFixed(1)}`);
    n.l1.setAttribute('d', _pl(j.P, j.K1, j.A1, j.T1)); n.a1.setAttribute('d', _pl(j.S, j.E1, j.W1));
  } else {
    n.lL.setAttribute('d', _pl(j.HL, j.KL, j.AL, j.TL)); n.lR.setAttribute('d', _pl(j.HR, j.KR, j.AR, j.TR));
    n.torso.setAttribute('d', _pl(j.SL, j.SR, j.HR, j.HL) + 'Z');
    n.neck.setAttribute('d', _pl([(j.SL[0] + j.SR[0]) / 2, (j.SL[1] + j.SR[1]) / 2], j.N));
    n.aL.setAttribute('d', _pl(j.SL, j.EL, j.WL)); n.aR.setAttribute('d', _pl(j.SR, j.ER, j.WR));
  }
  n.head.setAttribute('cx', j.H[0].toFixed(1)); n.head.setAttribute('cy', j.H[1].toFixed(1));
  for (const { d, e } of n.dyn) {
    if (d[0] === 'band') { const a = j[d[1]], b = j[d[2]]; e.setAttribute('x1', a[0]); e.setAttribute('y1', a[1]); e.setAttribute('x2', b[0]); e.setAttribute('y2', b[1]); }
    else if (d[0] === 'pedal') { const a = j[d[1]]; e.setAttribute('x', a[0] - 6); e.setAttribute('y', a[1] + 2); }
    else if (d[0] === 'dbv') { const a = j[d[1]], b = j[d[2]]; e.setAttribute('x', (a[0] + b[0]) / 2 - 2.5); e.setAttribute('y', (a[1] + b[1]) / 2 - 2); }
    else if (d[0] === 'dbP') { e.setAttribute('x', j.P[0] - 6.5); e.setAttribute('y', j.P[1] - 7.5); }
    else { const a = j[d[1]]; e.setAttribute('x', a[0] - 5); e.setAttribute('y', a[1] - 2.5); }
  }
}

/* ============================ жизненный цикл ============================ */
const _figs = new Set();
let _figRaf = 0;
const _reduced = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
function _figLoop(ts) {
  _figRaf = 0;
  for (const r of _figs) { if (!r.el.isConnected) { _figs.delete(r); continue; } _draw(r, ts / 1000); }
  if (_figs.size && !_reduced) _figRaf = requestAnimationFrame(_figLoop);
}
function mountFigures(root) {
  (root || document).querySelectorAll('.fig:not([data-on])').forEach(el => {
    el.setAttribute('data-on', '1');
    let r = null;
    try { r = _mount(el); } catch (e) { r = null; }
    if (!r) { el.remove(); return; }
    _figs.add(r); _draw(r, performance.now() / 1000);
  });
  if (_figs.size && !_figRaf && !_reduced) _figRaf = requestAnimationFrame(_figLoop);
}
/* HTML-заготовка схемы; монтируется автоматически, как только попадает в документ */
function figHtml(exId, lvl, col, cls) {
  if (!FIG[exId]) return '';
  return `<div class="fig ${cls || ''}" data-fex="${exId}" data-flv="${lvl || 1}" data-fcol="${col || 'var(--accent)'}"></div>`;
}
try { new MutationObserver(() => mountFigures()).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { /* без автоподключения */ }

/* Галерея для проверки: index.html?figs — все схемы и ключевые позы */
function figGallery() {
  const app = document.getElementById('app'); if (app) app.style.maxWidth = '1400px';
  let h = '<div class="topbar"><div class="grow"><h1>Схемы упражнений</h1><div class="sub">анимация и ключевые позы по уровням</div></div></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:0 12px">';
  for (const [id, f] of Object.entries(FIG)) {
    const lvls = f.byLevel ? Object.keys(f.byLevel).map(Number) : [1];
    for (const lv of lvls) {
      const s = figSpec(id, lv);
      h += `<div class="card"><h3 style="margin-top:0">${esc(EX[id] ? EX[id].name : id)} · ур. ${lv}${EX[id] && EX[id].v[lv - 1] ? ' — ' + esc(EX[id].v[lv - 1].n) : ''}</h3>${figHtml(id, lv)}
        <div class="figkeys">${s.keys.map((_, i) => `<div class="fig" data-fex="${id}" data-flv="${lv}" data-fkey="${i}" data-fcol="var(--ink-2)"></div>`).join('')}</div></div>`;
    }
  }
  return h + '</div>';
}

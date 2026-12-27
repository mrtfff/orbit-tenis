// Tenis kuralları, puanlama ve esnek sekme kuralı (saf mantık; DOM/Three yok).
//
// Kural özeti (kullanıcı onaylı "esnek sekme kuralı"):
//  a) Bir vuruştan sonra ilk sekme, rakip yarıda geçerli tekler alanına düşmelidir; aksi halde aut / file / kendi sahası → sayıyı rakip alır (serviste "servis hatası").
//  b) İlk sekme geçerliyse top oyunda kalır. Her oyuncu kendi yarısında top en fazla 1 kez sektikten sonra vurabilir;
//     vuruş sekme haklarını sıfırlar. Son vuran oyuncu da (top rakibin yarısında bir kez sekip geri döndüyse) kendi yarısında vurabilir.
//  c) Aynı yarıda 2. sekme olursa (veya top oyun alanı dışına çıkarsa) sayıyı son vuran oyuncu kazanır.
//  d) Geçerli sekme olmadan saha dışına çıkan top aut; geçerli sekmeden sonra çıkan top ise son vuranın sayısıdır.
//  e) Fileye çarpıp kendi tarafına düşen top kaybedilir; file üstünden aşıp geçerli alana düşen top oyunda kalır (let).
//  f) Servis: tek hak (basit servis); servis geçerli rakip alana düşmezse "servis hatası" → sayıyı karşılayan alır.
//  g) Puanlama tam tenis: 0-15-30-40, avantaj/deuce; oyun = en az 4 sayı + 2 fark; maç = ilk N oyun (varsayılan 4).

export const POINT_NAMES = ['0', '15', '30', '40'];
export const ERROR_REASONS = ['out', 'net', 'fault', 'ownSide', 'leftArenaOut'];

export class TennisMatch {
  constructor({ gamesToWin = 4, names = ['ORBIT-1', 'ORBIT-2'] } = {}) {
    this.gamesToWin = Math.max(1, Math.floor(gamesToWin));
    this.names = [...names];
    this.reset();
  }

  reset() {
    this.points = [0, 0];
    this.games = [0, 0];
    this.server = 0;
    this.phase = 'idle'; // 'idle' | 'serve' | 'rally' | 'point_over' | 'game_over' | 'match_over'
    this.lastHitter = null;
    this.validBounce = false;
    this.bouncesOnSide = [0, 0];
    this.servePending = false;
    this.lastHitWasServe = false;
    this.netTouched = false;
    this.rallyHits = 0;
    this.matchOver = false;
    this.winner = null;
    this.lastPoint = null;
    this.history = [];
    this.stats = {
      pointsWon: [0, 0], winners: [0, 0], unforcedErrors: [0, 0], aces: [0, 0],
      netFaults: [0, 0], serveFaults: [0, 0], totalPoints: 0, totalHits: 0,
      maxRallyHits: 0, longestRally: null, fastestShot: { speed: 0, ms: 0, kmh: 0, by: null, shotType: null },
      totalDistance: 0, matchStartSim: null, matchEndSim: null,
    };
  }

  get receiver() { return 1 - this.server; }

  /** Tam tenis puan gösterimi: ['40','AD'] gibi. */
  pointStrings() {
    const [a, b] = this.points;
    if (a >= 3 && b >= 3) {
      if (a === b) return ['40', '40'];
      return a > b ? ['AD', '40'] : ['40', 'AD'];
    }
    return [POINT_NAMES[Math.min(a, 3)], POINT_NAMES[Math.min(b, 3)]];
  }

  isDeuce() {
    const [a, b] = this.points;
    return a >= 3 && b >= 3 && a === b;
  }

  /** Yeni sayı başlat: servis sırası servis atan oyuncuda. */
  startPoint(simTime = 0) {
    if (this.matchOver) return false;
    this.phase = 'serve';
    this.servePending = true;
    this.lastHitWasServe = false;
    this.lastHitter = null;
    this.validBounce = false;
    this.bouncesOnSide = [0, 0];
    this.netTouched = false;
    this.rallyHits = 0;
    this._pointStartSim = simTime;
    if (this.stats.matchStartSim === null) this.stats.matchStartSim = simTime;
    return true;
  }

  /**
   * Vuruş yapılabilir mi? (topun kendi yarısında olması çağıranda kontrol edilir)
   *  - Servis: yalnızca servis atan oyuncu, top henüz atılmadan.
   *  - Ralli: rakip vurduysa kendi yarımda en fazla 1 sekme sonra vurabilirim.
   *    Ben vurduysam, top rakibin yarımda geçerli bir sekme yaptıysa (geri döndüyse) yine vurabilirim.
   */
  canHit(playerIdx) {
    if (this.phase === 'serve') return this.servePending && playerIdx === this.server && this.lastHitter === null;
    if (this.phase !== 'rally') return false;
    if (this.bouncesOnSide[playerIdx] > 1) return false;
    if (this.lastHitter === playerIdx) return this.validBounce;
    return true;
  }

  /** Raket vuruşu kaydı. */
  registerHit(playerIdx, { speed = 0, shotType = null, simTime = 0 } = {}) {
    const wasServe = this.servePending;
    this.servePending = false;
    this.lastHitWasServe = wasServe;
    this.lastHitter = playerIdx;
    this.validBounce = false;
    this.bouncesOnSide = [0, 0];
    this.netTouched = false;
    this.rallyHits += 1;
    this.phase = 'rally';
    this.stats.totalHits += 1;
    const ms = speed;
    if (ms > this.stats.fastestShot.ms) {
      this.stats.fastestShot = { speed: ms, ms, kmh: ms * 3.6, by: playerIdx, shotType, simTime };
    }
    if (this.rallyHits > this.stats.maxRallyHits) this.stats.maxRallyHits = this.rallyHits;
    return { wasServe, rallyHits: this.rallyHits };
  }

  /** Fileye çarpma bildirimi (aynı vuruş içinde geçerli sekme olursa let olur). */
  noteNet() { this.netTouched = true; }

  /**
   * Zemin sekmesi. side: 0 sol (P1), 1 sağ (P2); inCourt: temas noktası o yarının geçerli tekler alanında mı?
   * Döner: {type:'ignore'} | {type:'validBounce'|'bounce', ...} | {type:'point', winner, reason, ...}
   */
  registerBounce(side, inCourt, meta = {}) {
    if ((this.phase !== 'rally' && this.phase !== 'serve') || this.lastHitter === null) return { type: 'ignore' };
    const hitter = this.lastHitter;
    const other = 1 - hitter;
    if (!this.validBounce) {
      // İlk sekme: rakip yarıda ve geçerli alanda olmalı
      if (side !== other) {
        const reason = this.lastHitWasServe ? 'fault' : (this.netTouched ? 'net' : 'ownSide');
        return this.endPoint(other, reason, { hitter, ...meta });
      }
      if (!inCourt) {
        const reason = this.lastHitWasServe ? 'fault' : 'out';
        return this.endPoint(other, reason, { hitter, ...meta });
      }
      this.validBounce = true;
      this.bouncesOnSide[side] += 1;
      return { type: 'validBounce', side, hitter, other };
    }
    // Geçerli sekmeden sonraki sekmeler
    this.bouncesOnSide[side] += 1;
    if (this.bouncesOnSide[side] >= 2) {
      // Aynı yarıda 2. sekme → sayıyı son vuran oyuncu kazanır
      const reason = side === other ? 'doubleBounce' : 'returnedBounce';
      return this.endPoint(hitter, reason, { hitter, ...meta });
    }
    return { type: 'bounce', side, hitter, other };
  }

  /** Top oyun alanı (arena) dışına çıktı. */
  registerLeftArena() {
    if (this.phase !== 'rally' || this.lastHitter === null) return { type: 'ignore' };
    const hitter = this.lastHitter, other = 1 - hitter;
    if (this.validBounce) return this.endPoint(hitter, 'leftArenaAfter', { hitter });
    return this.endPoint(other, this.lastHitWasServe ? 'fault' : 'leftArenaOut', { hitter });
  }

  /** Sayıyı bitirir: istatistik, puan, oyun ve maç durumunu günceller. */
  endPoint(winner, reason, meta = {}) {
    if (this.matchOver) return { type: 'ignore' };
    const hitter = meta.hitter ?? this.lastHitter;
    const loser = 1 - winner;
    this.stats.pointsWon[winner] += 1;
    this.stats.totalPoints += 1;
    const isError = ERROR_REASONS.includes(reason);
    if (isError && hitter !== null) {
      this.stats.unforcedErrors[hitter] += 1;
      if (reason === 'net') this.stats.netFaults[hitter] += 1;
      if (reason === 'fault') this.stats.serveFaults[hitter] += 1;
    } else if (hitter === winner && ['doubleBounce', 'returnedBounce', 'leftArenaAfter'].includes(reason)) {
      this.stats.winners[winner] += 1;
      if (this.lastHitWasServe) this.stats.aces[winner] += 1;
    }
    if (this.rallyHits > (this.stats.longestRally?.hits ?? 0)) {
      this.stats.longestRally = { hits: this.rallyHits, winner, reason, pointIndex: this.history.length };
    }
    // puan
    this.points[winner] += 1;
    let gameWon = false, matchWon = false;
    const [a, b] = this.points;
    if (this.points[winner] >= 4 && this.points[winner] - this.points[loser] >= 2) {
      gameWon = true;
      this.games[winner] += 1;
      this.points = [0, 0];
      if (this.games[winner] >= this.gamesToWin) {
        matchWon = true; this.matchOver = true; this.winner = winner; this.phase = 'match_over';
      } else {
        this.phase = 'game_over';
        this.server = 1 - this.server; // servis her oyunda değişir
      }
    } else {
      this.phase = 'point_over';
    }
    const rec = {
      index: this.history.length, winner, reason, hits: this.rallyHits, hitter,
      gameWon, matchWon, meta,
      gamesAtEnd: [...this.games], pointsAtEnd: [...this.points], server: this.server,
    };
    this.lastPoint = rec;
    this.history.push(rec);
    return { type: 'point', ...rec };
  }

  snapshot() {
    return {
      points: [...this.points], games: [...this.games], pointStrings: this.pointStrings(),
      server: this.server, phase: this.phase, rallyHits: this.rallyHits, matchOver: this.matchOver,
      winner: this.winner, names: [...this.names],
    };
  }
}

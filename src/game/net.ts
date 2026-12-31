import { MqttWsClient } from './mqttWs';
import type {
  EmoteId,
  GameEvent,
  GameSnapshot,
  NetControl,
  NetHello,
  NetInput,
  NetLobby,
  NetReady,
  NetReject,
  NetStartMatch,
  PowerUpType,
} from './types';

// Secure TLS WebSocket MQTT brokers (port 8084/8884/8081).
// Pure WSS transport: bypasses WebRTC, STUN/TURN, NAT/CGNAT, mobile carrier blocks,
// adblockers, and device clock-skew issues. Works globally across PC, mobile, and distant countries.
const MQTT_BROKERS: string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const TOPIC_PREFIX = 'tank-arena-ws-v1';
const PEER_TIMEOUT_MS = 12000;
const HEARTBEAT_MS = 2500;
const PING_INTERVAL_MS = 4000;
const MAX_DEDUPE_IDS = 512;
const FAST_EVENT_TYPES = new Set<GameEvent['type']>(['shot', 'block_hit', 'dash', 'zone_tick']);

// Readable room codes without ambiguous chars (O, 0, I, 1)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 5): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

type MsgType =
  | 'hello'
  | 'lobby'
  | 'ready'
  | 'start'
  | 'input'
  | 'state'
  | 'event'
  | 'reject'
  | 'ctrl'
  | 'emote'
  | 'hb'
  | 'ping'
  | 'pong'
  | 'bye';

interface WireEnvelope {
  t: MsgType;
  f: string;
  to?: string;
  id?: number;
  sq?: number;
  b?: number; // client-reported fastest broker index
  d?: unknown;
}

// Compact tuple encoding cuts GameSnapshot JSON size by ~70% to avoid MQTT broker queueing/lag.
type PackedTank = [
  string, number, number, number, number,
  number, number, number, number, number,
  number, number, number, number, number,
  number, number, number, number, number, number,
  number, number // vx, vy for smooth client-side velocity extrapolation
];
type PackedBullet = [number, string, number, number, number, number, number, number, string];
type PackedPowerUp = [number, PowerUpType, number, number];
type PackedSnapshot = [
  number, number, number,
  PackedTank[],
  PackedBullet[],
  PackedPowerUp[],
  [number, number, number, number],
  [number, number]
];

function packSnapshot(s: GameSnapshot): PackedSnapshot {
  return [
    s.tick,
    s.elapsed,
    s.countdown,
    s.tanks.map((t) => [
      t.id, Math.round(t.x), Math.round(t.y), t.bodyAngle, t.turretAngle,
      t.hp, t.maxHp, t.alive, t.recoil, t.dashTime,
      t.rapid, t.heavy, t.speed, t.triple, t.giant,
      t.shieldHp, t.shieldTime, t.dashCharges, t.kills, t.stars, t.score,
      Math.round(t.vx), Math.round(t.vy),
    ]),
    s.bullets.map((b) => [
      b.id, b.ownerId, b.x, b.y, b.vx, b.vy, b.r, b.heavy, b.c,
    ]),
    s.powerUps.map((p) => [p.id, p.t, p.x, p.y]),
    [s.star.active ? 1 : 0, Math.round(s.star.x), Math.round(s.star.y), s.star.respawn],
    [s.zone?.active ? 1 : 0, Math.round(s.zone?.radius ?? 0)],
  ];
}

function unpackSnapshot(p: PackedSnapshot): GameSnapshot {
  return {
    tick: p[0],
    elapsed: p[1],
    countdown: p[2],
    tanks: p[3].map((t) => ({
      id: t[0], x: t[1], y: t[2], bodyAngle: t[3], turretAngle: t[4],
      hp: t[5], maxHp: t[6], alive: t[7], recoil: t[8], dashTime: t[9],
      rapid: t[10], heavy: t[11], speed: t[12], triple: t[13], giant: t[14],
      shieldHp: t[15], shieldTime: t[16], dashCharges: t[17], kills: t[18], stars: t[19], score: t[20],
      vx: t[21] ?? 0, vy: t[22] ?? 0,
    })),
    bullets: p[4].map((b) => ({
      id: b[0], ownerId: b[1], x: b[2], y: b[3], vx: b[4], vy: b[5], r: b[6], heavy: b[7], c: b[8],
    })),
    powerUps: p[5].map((pu) => ({ id: pu[0], t: pu[1], x: pu[2], y: pu[3] })),
    star: { active: p[6][0] === 1, x: p[6][1], y: p[6][2], respawn: p[6][3] },
    zone: { active: p[7][0] === 1, radius: p[7][1] },
  };
}

export interface NetCallbacks {
  onSelfReady?: (peerId: string) => void;
  onBrokerOpen?: () => void;
  onPeerJoin?: (peerId: string) => void;
  onPeerLeave?: (peerId: string) => void;
  onHello?: (data: NetHello, peerId: string) => void;
  onLobby?: (data: NetLobby, peerId: string) => void;
  onReady?: (data: NetReady, peerId: string) => void;
  onStart?: (data: NetStartMatch, peerId: string) => void;
  onInput?: (data: NetInput, peerId: string) => void;
  onState?: (data: GameSnapshot, peerId: string) => void;
  onEvent?: (data: GameEvent, peerId: string) => void;
  onReject?: (data: NetReject, peerId: string) => void;
  onControl?: (data: NetControl, peerId: string) => void;
  onEmote?: (data: { emote: EmoteId }, peerId: string) => void;
  onError?: (message: string, code?: string) => void;
}

function generatePeerId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36).slice(-4);
  return `p_${rand}${time}`;
}

export class TankNet {
  private clients: MqttWsClient[] = [];
  private callbacks: NetCallbacks = {};
  private peersLastSeen = new Map<string, number>();
  private peerBrokers = new Map<string, Set<number>>();
  private peerPreferredBroker = new Map<string, number>();
  private peerLastBroker = new Map<string, number>();
  private brokerRttMs = new Map<number, number>();
  private preferredBrokerIdx: number | null = null;
  private lastLoggedBestIdx = -1;
  private lastInputSeq = new Map<string, number>();
  private lastStateSeq = -1;
  private seenMsgIds = new Set<string>();
  private seenMsgQueue: string[] = [];

  private msgIdSeq = 1;
  private highFreqSeq = 1;
  private hbTimer: number | null = null;
  private pingTimer: number | null = null;
  private pageHideHandler: (() => void) | null = null;
  private destroyed = true;

  public selfId = '';
  public roomCode = '';
  public isHost = false;

  private topicToHost = '';
  private topicToAll = '';

  public getPeerIds(): string[] {
    return Array.from(this.peersLastSeen.keys());
  }

  public getRelayStats(): { open: number; total: number } {
    const open = this.clients.filter((c) => c.isOpen()).length;
    return { open, total: MQTT_BROKERS.length };
  }

  public async connect(
    roomCode: string,
    isHost: boolean,
    callbacks: NetCallbacks
  ): Promise<string> {
    await this.leave();

    this.destroyed = false;
    this.roomCode = normalizeRoomCode(roomCode);
    this.isHost = isHost;
    this.callbacks = callbacks;
    this.selfId = generatePeerId();
    this.topicToHost = `${TOPIC_PREFIX}/${this.roomCode}/h`;
    this.topicToAll = `${TOPIC_PREFIX}/${this.roomCode}/a`;
    this.msgIdSeq = 1;
    this.highFreqSeq = 1;
    this.lastStateSeq = -1;
    this.lastLoggedBestIdx = -1;
    this.peersLastSeen.clear();
    this.peerBrokers.clear();
    this.peerPreferredBroker.clear();
    this.peerLastBroker.clear();
    this.brokerRttMs.clear();
    this.preferredBrokerIdx = null;
    this.lastInputSeq.clear();
    this.seenMsgIds.clear();
    this.seenMsgQueue = [];

    callbacks.onSelfReady?.(this.selfId);

    const subscribeTopic = isHost ? [this.topicToHost] : [this.topicToAll];

    this.clients = MQTT_BROKERS.map((url, brokerIdx) => {
      return new MqttWsClient({
        url,
        topics: subscribeTopic,
        onConnect: () => {
          if (this.destroyed) return;
          console.info(`[TankNet] Connected to ${url} (room ${this.roomCode})`);
          this.sendHeartbeat(brokerIdx);
          if (!this.isHost) {
            this.callbacks.onBrokerOpen?.();
            this.sendPing(brokerIdx);
          }
        },
        onMessage: (_topic, payload) => {
          if (this.destroyed) return;
          this.handleRawMessage(payload, brokerIdx);
        },
      });
    });

    // Periodic heartbeat + stale peer pruning
    this.hbTimer = window.setInterval(() => {
      if (this.destroyed) return;
      this.sendHeartbeat();
      const now = Date.now();
      for (const [peerId, ts] of Array.from(this.peersLastSeen.entries())) {
        if (now - ts > PEER_TIMEOUT_MS) {
          this.peersLastSeen.delete(peerId);
          this.peerBrokers.delete(peerId);
          this.peerPreferredBroker.delete(peerId);
          this.peerLastBroker.delete(peerId);
          this.lastInputSeq.delete(peerId);
          console.info(`[TankNet] Peer timed out: ${peerId}`);
          this.callbacks.onPeerLeave?.(peerId);
        }
      }
    }, HEARTBEAT_MS);

    // Measure RTT per broker from client to host so traffic always uses the fastest path
    if (!isHost) {
      this.pingTimer = window.setInterval(() => {
        if (this.destroyed) return;
        for (let i = 0; i < this.clients.length; i++) {
          if (this.clients[i]?.isOpen()) this.sendPing(i);
        }
      }, PING_INTERVAL_MS);
    }

    this.pageHideHandler = () => {
      this.publishReliable(this.isHost ? this.topicToAll : this.topicToHost, {
        t: 'bye',
        f: this.selfId,
      });
    };
    window.addEventListener('pagehide', this.pageHideHandler);

    return this.selfId;
  }

  private sendPing(brokerIdx: number): void {
    const client = this.clients[brokerIdx];
    if (!client?.isOpen()) return;
    const msg: WireEnvelope = { t: 'ping', f: this.selfId, d: performance.now() };
    if (this.preferredBrokerIdx !== null) msg.b = this.preferredBrokerIdx;
    client.publish(this.topicToHost, JSON.stringify(msg), true);
  }

  private handleRawMessage(raw: string, brokerIdx: number): void {
    let env: WireEnvelope;
    try {
      env = JSON.parse(raw) as WireEnvelope;
    } catch {
      return;
    }
    if (!env || typeof env.t !== 'string' || typeof env.f !== 'string') return;
    if (env.f === this.selfId) return;
    if (env.to && env.to !== this.selfId) return;

    // Deduplicate reliable messages arriving across multiple redundant brokers
    if (env.id !== undefined) {
      const key = `${env.f}:${env.id}`;
      if (this.seenMsgIds.has(key)) return;
      this.seenMsgIds.add(key);
      this.seenMsgQueue.push(key);
      if (this.seenMsgQueue.length > MAX_DEDUPE_IDS) {
        const oldest = this.seenMsgQueue.shift();
        if (oldest) this.seenMsgIds.delete(oldest);
      }
    }

    const peerId = env.f;
    let bSet = this.peerBrokers.get(peerId);
    if (!bSet) {
      bSet = new Set<number>();
      this.peerBrokers.set(peerId, bSet);
    }
    bSet.add(brokerIdx);
    this.peerLastBroker.set(peerId, brokerIdx);
    if (this.isHost && typeof env.b === 'number' && env.b >= 0 && env.b < MQTT_BROKERS.length) {
      const prevPref = this.peerPreferredBroker.get(peerId);
      if (prevPref !== env.b) {
        this.peerPreferredBroker.set(peerId, env.b);
        console.info(`[TankNet] Synced with peer's fastest broker: ${MQTT_BROKERS[env.b]}`);
      }
    }

    if (env.t === 'ping' && this.isHost && typeof env.d === 'number') {
      const payload = JSON.stringify({
        t: 'pong',
        f: this.selfId,
        to: peerId,
        d: env.d,
      } satisfies WireEnvelope);
      this.clients[brokerIdx]?.publish(this.topicToAll, payload, true);
      return;
    }

    if (env.t === 'pong' && !this.isHost && typeof env.d === 'number') {
      const rtt = Math.max(1, Math.round(performance.now() - env.d));
      const prev = this.brokerRttMs.get(brokerIdx);
      const smoothed = prev === undefined ? rtt : Math.round(prev * 0.6 + rtt * 0.4);
      this.brokerRttMs.set(brokerIdx, smoothed);
      const best = this.pickBestOpenBroker(bSet);
      if (best !== null) {
        this.preferredBrokerIdx = best;
        if (best !== this.lastLoggedBestIdx) {
          this.lastLoggedBestIdx = best;
          console.info(`[TankNet] Fastest broker: ${MQTT_BROKERS[best]} (~${this.brokerRttMs.get(best) ?? rtt} ms RTT)`);
          // Immediately inform the host so state snapshots switch to this exact broker too
          this.sendHeartbeat(best);
        }
      }
      return;
    }

    if (env.t === 'bye') {
      if (this.peersLastSeen.delete(peerId)) {
        this.peerBrokers.delete(peerId);
        this.peerPreferredBroker.delete(peerId);
        this.peerLastBroker.delete(peerId);
        this.lastInputSeq.delete(peerId);
        console.info(`[TankNet] Peer left: ${peerId}`);
        this.callbacks.onPeerLeave?.(peerId);
      }
      return;
    }

    const isNewPeer = !this.peersLastSeen.has(peerId);
    this.peersLastSeen.set(peerId, Date.now());
    if (isNewPeer) {
      console.info(`[TankNet] Peer discovered: ${peerId}`);
      this.callbacks.onPeerJoin?.(peerId);
    }

    switch (env.t) {
      case 'hb':
        return;
      case 'hello':
        this.callbacks.onHello?.(env.d as NetHello, peerId);
        return;
      case 'lobby':
        this.callbacks.onLobby?.(env.d as NetLobby, peerId);
        return;
      case 'ready':
        this.callbacks.onReady?.(env.d as NetReady, peerId);
        return;
      case 'start':
        this.lastStateSeq = -1;
        this.callbacks.onStart?.(env.d as NetStartMatch, peerId);
        return;
      case 'input': {
        if (typeof env.sq === 'number') {
          const prev = this.lastInputSeq.get(peerId) ?? -1;
          if (env.sq <= prev && prev - env.sq < 10000) return;
          this.lastInputSeq.set(peerId, env.sq);
        }
        this.callbacks.onInput?.(env.d as NetInput, peerId);
        return;
      }
      case 'state': {
        if (typeof env.sq === 'number') {
          if (env.sq <= this.lastStateSeq && this.lastStateSeq - env.sq < 10000) return;
          this.lastStateSeq = env.sq;
        }
        const snap = Array.isArray(env.d)
          ? unpackSnapshot(env.d as PackedSnapshot)
          : (env.d as GameSnapshot);
        this.callbacks.onState?.(snap, peerId);
        return;
      }
      case 'event':
        this.callbacks.onEvent?.(env.d as GameEvent, peerId);
        return;
      case 'reject':
        this.callbacks.onReject?.(env.d as NetReject, peerId);
        return;
      case 'ctrl':
        this.callbacks.onControl?.(env.d as NetControl, peerId);
        return;
      case 'emote':
        this.callbacks.onEmote?.(env.d as { emote: EmoteId }, peerId);
        return;
    }
  }

  private pickBrokerForPeer(peerId: string, brokers: Set<number>): number | null {
    if (this.isHost) {
      const pref = this.peerPreferredBroker.get(peerId);
      if (pref !== undefined && brokers.has(pref) && this.clients[pref]?.isOpen()) {
        return pref;
      }
      const last = this.peerLastBroker.get(peerId);
      if (last !== undefined && brokers.has(last) && this.clients[last]?.isOpen()) {
        return last;
      }
    }
    return this.pickBestOpenBroker(brokers);
  }

  private pickBestOpenBroker(brokers: Set<number>): number | null {
    let bestIdx: number | null = null;
    let bestRtt = Infinity;
    for (let i = 0; i < this.clients.length; i++) {
      if (!brokers.has(i) || !this.clients[i]?.isOpen()) continue;
      const rtt = this.brokerRttMs.get(i) ?? 5000 + i;
      if (rtt < bestRtt) {
        bestRtt = rtt;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private sendHeartbeat(specificBrokerIdx?: number): void {
    const topic = this.isHost ? this.topicToAll : this.topicToHost;
    const msg: WireEnvelope = { t: 'hb', f: this.selfId };
    if (!this.isHost && this.preferredBrokerIdx !== null) {
      msg.b = this.preferredBrokerIdx;
    }
    const payload = JSON.stringify(msg);
    if (specificBrokerIdx !== undefined) {
      this.clients[specificBrokerIdx]?.publish(topic, payload, true);
      return;
    }
    for (const c of this.clients) {
      if (c.isOpen()) c.publish(topic, payload, true);
    }
  }

  private publishReliable(topic: string, env: Omit<WireEnvelope, 'id'>): void {
    if (this.destroyed) return;
    const msg: WireEnvelope = { ...env, id: this.msgIdSeq++ };
    const payload = JSON.stringify(msg);
    for (const c of this.clients) {
      if (c.isOpen()) c.publish(topic, payload, false);
    }
  }

  private publishHighFreq(topic: string, env: Omit<WireEnvelope, 'sq'>): void {
    if (this.destroyed) return;
    const msg: WireEnvelope = { ...env, sq: this.highFreqSeq++ };
    if (!this.isHost && env.t === 'input' && this.preferredBrokerIdx !== null) {
      msg.b = this.preferredBrokerIdx;
    }
    const payload = JSON.stringify(msg);

    const targets = new Set<number>();
    if (env.to) {
      const bSet = this.peerBrokers.get(env.to);
      if (bSet) {
        const best = this.pickBrokerForPeer(env.to, bSet);
        if (best !== null) targets.add(best);
      }
    } else {
      for (const [peerId, bSet] of this.peerBrokers.entries()) {
        const best = this.pickBrokerForPeer(peerId, bSet);
        if (best !== null) targets.add(best);
      }
    }

    if (targets.size === 0) {
      const fallback = this.clients.find((c) => c.isOpen());
      fallback?.publish(topic, payload, true);
      return;
    }

    for (const idx of targets) {
      this.clients[idx]?.publish(topic, payload, true);
    }
  }

  public sendHello(data: NetHello, target?: string): void {
    this.publishReliable(this.topicToHost, { t: 'hello', f: this.selfId, to: target, d: data });
  }
  public sendLobby(data: NetLobby, target?: string): void {
    this.publishReliable(this.topicToAll, { t: 'lobby', f: this.selfId, to: target, d: data });
  }
  public sendReady(data: NetReady, target?: string): void {
    this.publishReliable(this.topicToHost, { t: 'ready', f: this.selfId, to: target, d: data });
  }
  public sendStart(data: NetStartMatch, target?: string): void {
    this.highFreqSeq = 1;
    this.lastInputSeq.clear();
    this.publishReliable(this.topicToAll, { t: 'start', f: this.selfId, to: target, d: data });
  }
  public sendInput(data: NetInput, target?: string): void {
    this.publishHighFreq(this.topicToHost, { t: 'input', f: this.selfId, to: target, d: data });
  }
  public sendState(data: GameSnapshot, target?: string): void {
    this.publishHighFreq(this.topicToAll, { t: 'state', f: this.selfId, to: target, d: packSnapshot(data) });
  }
  public sendEvent(data: GameEvent, target?: string): void {
    if (FAST_EVENT_TYPES.has(data.type)) {
      this.publishHighFreq(this.topicToAll, { t: 'event', f: this.selfId, to: target, d: data });
    } else {
      this.publishReliable(this.topicToAll, { t: 'event', f: this.selfId, to: target, d: data });
    }
  }
  public sendReject(data: NetReject, target: string): void {
    this.publishReliable(this.topicToAll, { t: 'reject', f: this.selfId, to: target, d: data });
  }
  public sendControl(data: NetControl, target?: string): void {
    this.publishReliable(this.topicToAll, { t: 'ctrl', f: this.selfId, to: target, d: data });
  }
  public sendEmote(data: { emote: EmoteId }, target?: string): void {
    this.publishReliable(this.topicToHost, { t: 'emote', f: this.selfId, to: target, d: data });
  }

  public async leave(): Promise<void> {
    if (!this.destroyed && this.clients.length > 0 && this.selfId) {
      try {
        this.publishReliable(this.isHost ? this.topicToAll : this.topicToHost, {
          t: 'bye',
          f: this.selfId,
        });
      } catch {
        // ignore
      }
    }
    this.destroyed = true;
    if (this.hbTimer !== null) {
      window.clearInterval(this.hbTimer);
      this.hbTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pageHideHandler) {
      window.removeEventListener('pagehide', this.pageHideHandler);
      this.pageHideHandler = null;
    }
    const oldClients = this.clients;
    this.clients = [];
    this.peersLastSeen.clear();
    this.peerBrokers.clear();
    this.peerPreferredBroker.clear();
    this.peerLastBroker.clear();
    this.brokerRttMs.clear();
    this.preferredBrokerIdx = null;
    this.lastInputSeq.clear();
    for (const c of oldClients) {
      c.close();
    }
  }
}

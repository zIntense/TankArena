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
const MAX_DEDUPE_IDS = 512;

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
  | 'bye';

interface WireEnvelope {
  t: MsgType;
  f: string;
  to?: string;
  id?: number;
  sq?: number;
  d?: unknown;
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
  private lastInputSeq = new Map<string, number>();
  private lastStateSeq = -1;
  private seenMsgIds = new Set<string>();
  private seenMsgQueue: string[] = [];

  private msgIdSeq = 1;
  private highFreqSeq = 1;
  private hbTimer: number | null = null;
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
    this.peersLastSeen.clear();
    this.peerBrokers.clear();
    this.lastInputSeq.clear();
    this.seenMsgIds.clear();
    this.seenMsgQueue = [];

    // Immediately notify caller of our stable ID (no async crypto delay!)
    callbacks.onSelfReady?.(this.selfId);

    const subscribeTopic = isHost ? [this.topicToHost] : [this.topicToAll];

    this.clients = MQTT_BROKERS.map((url, brokerIdx) => {
      return new MqttWsClient({
        url,
        topics: subscribeTopic,
        onConnect: () => {
          if (this.destroyed) return;
          console.info(`[TankNet] Connected to ${url} (room ${this.roomCode})`);
          // Send immediate heartbeat so host/clients discover each other in <200ms
          this.sendHeartbeat(brokerIdx);
          if (!this.isHost) {
            this.callbacks.onBrokerOpen?.();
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
          this.lastInputSeq.delete(peerId);
          console.info(`[TankNet] Peer timed out: ${peerId}`);
          this.callbacks.onPeerLeave?.(peerId);
        }
      }
    }, HEARTBEAT_MS);

    // Send graceful bye when closing tab / switching away permanently
    this.pageHideHandler = () => {
      this.publishReliable(this.isHost ? this.topicToAll : this.topicToHost, {
        t: 'bye',
        f: this.selfId,
      });
    };
    window.addEventListener('pagehide', this.pageHideHandler);

    return this.selfId;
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

    if (env.t === 'bye') {
      if (this.peersLastSeen.delete(peerId)) {
        this.peerBrokers.delete(peerId);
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
        this.callbacks.onState?.(env.d as GameSnapshot, peerId);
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

  private sendHeartbeat(specificBrokerIdx?: number): void {
    const topic = this.isHost ? this.topicToAll : this.topicToHost;
    const payload = JSON.stringify({ t: 'hb', f: this.selfId } satisfies WireEnvelope);
    if (specificBrokerIdx !== undefined) {
      this.clients[specificBrokerIdx]?.publish(topic, payload);
      return;
    }
    for (const c of this.clients) {
      if (c.isOpen()) c.publish(topic, payload);
    }
  }

  // Reliable control messages: send across ALL open brokers so even if PC and phone
  // only share 1 broker, delivery is immediate; receiver deduplicates by msg id.
  private publishReliable(topic: string, env: Omit<WireEnvelope, 'id'>): void {
    if (this.destroyed) return;
    const msg: WireEnvelope = { ...env, id: this.msgIdSeq++ };
    const payload = JSON.stringify(msg);
    for (const c of this.clients) {
      if (c.isOpen()) c.publish(topic, payload);
    }
  }

  // High-frequency game updates (state / input): send only on brokers where active peers
  // were actually observed (falls back to first open broker) to minimize bandwidth.
  private publishHighFreq(topic: string, env: Omit<WireEnvelope, 'sq'>): void {
    if (this.destroyed) return;
    const msg: WireEnvelope = { ...env, sq: this.highFreqSeq++ };
    const payload = JSON.stringify(msg);

    const pickBestOpenBroker = (brokers: Set<number>): number | null => {
      // Priority order: EMQX (0) -> HiveMQ (1) -> Mosquitto (2)
      for (let i = 0; i < this.clients.length; i++) {
        if (brokers.has(i) && this.clients[i]?.isOpen()) return i;
      }
      return null;
    };

    const targets = new Set<number>();
    if (env.to) {
      const bSet = this.peerBrokers.get(env.to);
      if (bSet) {
        const best = pickBestOpenBroker(bSet);
        if (best !== null) targets.add(best);
      }
    } else {
      for (const bSet of this.peerBrokers.values()) {
        const best = pickBestOpenBroker(bSet);
        if (best !== null) targets.add(best);
      }
    }

    if (targets.size === 0) {
      const fallback = this.clients.find((c) => c.isOpen());
      fallback?.publish(topic, payload);
      return;
    }

    for (const idx of targets) {
      this.clients[idx]?.publish(topic, payload);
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
    this.publishHighFreq(this.topicToAll, { t: 'state', f: this.selfId, to: target, d: data });
  }
  public sendEvent(data: GameEvent, target?: string): void {
    this.publishReliable(this.topicToAll, { t: 'event', f: this.selfId, to: target, d: data });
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
    if (this.pageHideHandler) {
      window.removeEventListener('pagehide', this.pageHideHandler);
      this.pageHideHandler = null;
    }
    const oldClients = this.clients;
    this.clients = [];
    this.peersLastSeen.clear();
    this.peerBrokers.clear();
    this.lastInputSeq.clear();
    for (const c of oldClients) {
      c.close();
    }
  }
}

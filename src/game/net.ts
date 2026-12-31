import { getRelaySockets, joinRoom, type Room } from '@trystero-p2p/mqtt';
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

const APP_ID = 'tank-arena-p2p-v2';

// Public TLS MQTT-over-WebSocket brokers (from @trystero-p2p/mqtt v0.27.1).
// Unlike Nostr relays, MQTT brokers have NO clock-skew filtering (subscribeSince)
// and NO NIP-16 ephemeral-event drops, so PC <-> mobile discovery is instant and global.
const MQTT_BROKERS: string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

// Public Open Relay TURN fallback so mobile 4G/5G (CGNAT / symmetric NAT), strict Wi-Fi,
// and distant players across different countries can connect when direct P2P hole-punching fails.
// Trystero's default Google + Cloudflare STUN servers remain active alongside these.
const PUBLIC_TURN_SERVERS = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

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

export interface NetCallbacks {
  onSelfReady?: (peerId: string) => void;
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

export class TankNet {
  private room: Room | null = null;
  private peers = new Set<string>();
  public selfId = '';
  public roomCode = '';
  public isHost = false;
  private destroyed = false;

  private sendHelloFn?: (data: NetHello, target?: string) => void;
  private sendLobbyFn?: (data: NetLobby, target?: string) => void;
  private sendReadyFn?: (data: NetReady, target?: string) => void;
  private sendStartFn?: (data: NetStartMatch, target?: string) => void;
  private sendInputFn?: (data: NetInput, target?: string) => void;
  private sendStateFn?: (data: GameSnapshot, target?: string) => void;
  private sendEventFn?: (data: GameEvent, target?: string) => void;
  private sendRejectFn?: (data: NetReject, target?: string) => void;
  private sendControlFn?: (data: NetControl, target?: string) => void;
  private sendEmoteFn?: (data: { emote: EmoteId }, target?: string) => void;

  public getPeerIds(): string[] {
    return Array.from(this.peers);
  }

  public getRelayStats(): { open: number; total: number } {
    try {
      const sockets = getRelaySockets();
      const urls = Object.keys(sockets);
      const open = urls.filter((u) => sockets[u]?.readyState === WebSocket.OPEN).length;
      return { open, total: Math.max(MQTT_BROKERS.length, urls.length) };
    } catch {
      return { open: 0, total: MQTT_BROKERS.length };
    }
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
    this.peers.clear();

    // Fallback local ID before room resolves so solo bots work instantaneously even offline
    this.selfId = `local_${Math.random().toString(36).slice(2, 10)}`;

    // WebRTC + Trystero require Web Crypto API (HTTPS or localhost)
    if (typeof window !== 'undefined' && !window.crypto?.subtle) {
      callbacks.onError?.(
        'Multiplayer requires HTTPS (open the GitHub Pages URL or localhost).',
        'insecure-context'
      );
      return this.selfId;
    }

    try {
      const room = joinRoom(
        {
          appId: APP_ID,
          relayConfig: {
            urls: MQTT_BROKERS,
            warnOnRelayFailure: true,
          },
          turnConfig: PUBLIC_TURN_SERVERS,
        },
        `room-${this.roomCode}`
      );
      this.room = room;

      const isActive = () => !this.destroyed && this.room === room;

      const helloAct = room.makeAction<NetHello>('hello');
      const lobbyAct = room.makeAction<NetLobby>('lobby');
      const readyAct = room.makeAction<NetReady>('ready');
      const startAct = room.makeAction<NetStartMatch>('start');
      const inputAct = room.makeAction<NetInput>('input');
      const stateAct = room.makeAction<GameSnapshot>('state');
      const eventAct = room.makeAction<GameEvent>('event');
      const rejectAct = room.makeAction<NetReject>('reject');
      const ctrlAct = room.makeAction<NetControl>('ctrl');
      const emoteAct = room.makeAction<{ emote: EmoteId }>('emote');

      this.sendHelloFn = (data, target) => {
        helloAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendLobbyFn = (data, target) => {
        lobbyAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendReadyFn = (data, target) => {
        readyAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendStartFn = (data, target) => {
        startAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendInputFn = (data, target) => {
        inputAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendStateFn = (data, target) => {
        stateAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendEventFn = (data, target) => {
        eventAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendRejectFn = (data, target) => {
        rejectAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendControlFn = (data, target) => {
        ctrlAct.send(data, target ? { target } : undefined).catch(() => {});
      };
      this.sendEmoteFn = (data, target) => {
        emoteAct.send(data, target ? { target } : undefined).catch(() => {});
      };

      helloAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onHello?.(d, peerId);
      });
      lobbyAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onLobby?.(d, peerId);
      });
      readyAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onReady?.(d, peerId);
      });
      startAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onStart?.(d, peerId);
      });
      inputAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onInput?.(d, peerId);
      });
      stateAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onState?.(d, peerId);
      });
      eventAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onEvent?.(d, peerId);
      });
      rejectAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onReject?.(d, peerId);
      });
      ctrlAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onControl?.(d, peerId);
      });
      emoteAct.onMessage((d, { peerId }) => {
        if (isActive()) callbacks.onEmote?.(d, peerId);
      });

      room.onPeerJoin(
        ({ peerId }) => {
          if (!isActive()) return;
          this.peers.add(peerId);
          console.info(`[TankNet] Peer joined: ${peerId}`);
          callbacks.onPeerJoin?.(peerId);
        },
        { replay: true }
      );
      room.onPeerLeave(({ peerId }) => {
        if (!isActive()) return;
        this.peers.delete(peerId);
        console.info(`[TankNet] Peer left: ${peerId}`);
        callbacks.onPeerLeave?.(peerId);
      });
      room.onError((err) => {
        if (!isActive()) return;
        console.warn(`[TankNet] ${err.code}: ${err.message}`);
        if (err.code === 'relay-failed') {
          callbacks.onError?.(
            'Could not reach signaling servers. Check your connection/VPN and tap Retry.',
            err.code
          );
        } else if (err.code === 'peer-connect-failed' || err.code === 'handshake-failed') {
          callbacks.onError?.(
            'Direct WebRTC blocked by network — trying TURN relay…',
            err.code
          );
        } else if (err.code === 'decrypt-failed') {
          callbacks.onError?.(
            'Handshake mismatch while connecting to room — tap Retry.',
            err.code
          );
        }
      });

      const selfInfo = await room.getSelf();
      if (isActive() && selfInfo?.peerId) {
        this.selfId = selfInfo.peerId;
        console.info(`[TankNet] Ready in room ${this.roomCode} as ${this.selfId}`);
        callbacks.onSelfReady?.(this.selfId);
      }
    } catch (err) {
      console.error('[TankNet] Init failed:', err);
      callbacks.onError?.(
        err instanceof Error ? err.message : 'Could not initialize WebRTC room',
        'init-failed'
      );
    }

    return this.selfId;
  }

  public sendHello(data: NetHello, target?: string): void {
    this.sendHelloFn?.(data, target);
  }
  public sendLobby(data: NetLobby, target?: string): void {
    this.sendLobbyFn?.(data, target);
  }
  public sendReady(data: NetReady, target?: string): void {
    this.sendReadyFn?.(data, target);
  }
  public sendStart(data: NetStartMatch, target?: string): void {
    this.sendStartFn?.(data, target);
  }
  public sendInput(data: NetInput, target?: string): void {
    this.sendInputFn?.(data, target);
  }
  public sendState(data: GameSnapshot, target?: string): void {
    this.sendStateFn?.(data, target);
  }
  public sendEvent(data: GameEvent, target?: string): void {
    this.sendEventFn?.(data, target);
  }
  public sendReject(data: NetReject, target: string): void {
    this.sendRejectFn?.(data, target);
  }
  public sendControl(data: NetControl, target?: string): void {
    this.sendControlFn?.(data, target);
  }
  public sendEmote(data: { emote: EmoteId }, target?: string): void {
    this.sendEmoteFn?.(data, target);
  }

  public async leave(): Promise<void> {
    this.destroyed = true;
    this.peers.clear();
    const r = this.room;
    this.room = null;
    this.sendHelloFn = undefined;
    this.sendLobbyFn = undefined;
    this.sendReadyFn = undefined;
    this.sendStartFn = undefined;
    this.sendInputFn = undefined;
    this.sendStateFn = undefined;
    this.sendEventFn = undefined;
    this.sendRejectFn = undefined;
    this.sendControlFn = undefined;
    this.sendEmoteFn = undefined;
    if (r) {
      try {
        await r.leave();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

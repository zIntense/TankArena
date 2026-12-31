import { joinRoom, type Room } from 'trystero';
import type {
  GameEvent,
  GameSnapshot,
  NetControl,
  NetHello,
  NetInput,
  NetLobby,
  NetReady,
  NetReject,
  EmoteId,
  NetStartMatch,
} from './types';

const APP_ID = 'tank-arena-p2p-v1';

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
  onError?: (message: string) => void;
}

export class TankNet {
  private room: Room | null = null;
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

  public async connect(
    roomCode: string,
    isHost: boolean,
    callbacks: NetCallbacks
  ): Promise<string> {
    await this.leave();
    this.destroyed = false;
    this.roomCode = normalizeRoomCode(roomCode);
    this.isHost = isHost;

    // Fallback local ID before room resolves so solo bots work instantaneously even offline
    this.selfId = `local_${Math.random().toString(36).slice(2, 10)}`;

    try {
      const room = joinRoom({ appId: APP_ID }, `room-${this.roomCode}`);
      this.room = room;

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

      helloAct.onMessage((d, { peerId }) => callbacks.onHello?.(d, peerId));
      lobbyAct.onMessage((d, { peerId }) => callbacks.onLobby?.(d, peerId));
      readyAct.onMessage((d, { peerId }) => callbacks.onReady?.(d, peerId));
      startAct.onMessage((d, { peerId }) => callbacks.onStart?.(d, peerId));
      inputAct.onMessage((d, { peerId }) => callbacks.onInput?.(d, peerId));
      stateAct.onMessage((d, { peerId }) => callbacks.onState?.(d, peerId));
      eventAct.onMessage((d, { peerId }) => callbacks.onEvent?.(d, peerId));
      rejectAct.onMessage((d, { peerId }) => callbacks.onReject?.(d, peerId));
      ctrlAct.onMessage((d, { peerId }) => callbacks.onControl?.(d, peerId));
      emoteAct.onMessage((d, { peerId }) => callbacks.onEmote?.(d, peerId));

      room.onPeerJoin(({ peerId }) => {
        if (this.destroyed) return;
        callbacks.onPeerJoin?.(peerId);
      });
      room.onPeerLeave(({ peerId }) => {
        if (this.destroyed) return;
        callbacks.onPeerLeave?.(peerId);
      });
      room.onError((err) => {
        if (this.destroyed) return;
        // Relay warnings shouldn't break offline bot play
        if (err.code === 'peer-connect-failed' || err.code === 'handshake-failed') {
          callbacks.onError?.(err.message);
        }
      });

      const selfInfo = await room.getSelf();
      if (!this.destroyed && selfInfo?.peerId) {
        this.selfId = selfInfo.peerId;
        callbacks.onSelfReady?.(this.selfId);
      }
    } catch (err) {
      callbacks.onError?.(
        err instanceof Error ? err.message : 'Could not initialize WebRTC room'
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

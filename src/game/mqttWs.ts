// Minimal, zero-dependency browser-native MQTT 3.1.1 client over TLS WebSockets (wss://).
// Works directly on GitHub Pages, mobile 4G/5G, strict firewalls, and across countries
// without WebRTC, STUN, TURN, NAT traversal, Node Buffer polyfills, or backend servers.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeUtf8String(str: string): Uint8Array<ArrayBuffer> {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeRemainingLength(length: number): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  let x = length;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function buildPacket(firstByte: number, parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let bodyLen = 0;
  for (const p of parts) bodyLen += p.length;
  const remLen = encodeRemainingLength(bodyLen);
  const out = new Uint8Array(1 + remLen.length + bodyLen);
  out[0] = firstByte;
  out.set(remLen, 1);
  let offset = 1 + remLen.length;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function encodeConnect(clientId: string, keepAliveSec = 30): Uint8Array<ArrayBuffer> {
  // Protocol Name "MQTT", Level 4 (3.1.1), Clean Session (0x02), Keep Alive
  const varHeader = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54,
    0x04,
    0x02,
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff,
  ]);
  return buildPacket(0x10, [varHeader, encodeUtf8String(clientId)]);
}

function encodeSubscribe(packetId: number, topics: string[]): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [
    new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]),
  ];
  for (const t of topics) {
    parts.push(encodeUtf8String(t));
    parts.push(new Uint8Array([0x00])); // QoS 0
  }
  return buildPacket(0x82, parts);
}

function encodePublish(topic: string, payload: string): Uint8Array<ArrayBuffer> {
  return buildPacket(0x30, [encodeUtf8String(topic), encoder.encode(payload)]);
}

const PINGREQ = new Uint8Array([0xc0, 0x00]);
const DISCONNECT = new Uint8Array([0xe0, 0x00]);

function randomClientId(): string {
  // Keep <= 23 chars for maximum MQTT 3.1.1 broker compatibility
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = 'ta_';
  for (let i = 0; i < 16; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export interface MqttWsOptions {
  url: string;
  topics: string[];
  onMessage: (topic: string, payload: string) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export class MqttWsClient {
  public readonly url: string;
  private topics: string[];
  private onMessage: (topic: string, payload: string) => void;
  private onConnect?: () => void;
  private onDisconnect?: () => void;

  private ws: WebSocket | null = null;
  private closed = false;
  private ready = false;
  private rxBuf: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private retryMs = 1500;
  private packetId = 1;

  constructor(opts: MqttWsOptions) {
    this.url = opts.url;
    this.topics = opts.topics;
    this.onMessage = opts.onMessage;
    this.onConnect = opts.onConnect;
    this.onDisconnect = opts.onDisconnect;
    this.connect();
  }

  public isOpen(): boolean {
    return !this.closed && this.ready && this.ws?.readyState === WebSocket.OPEN;
  }

  public publish(topic: string, payload: string, dropIfCongested = false): boolean {
    if (!this.isOpen() || !this.ws) return false;
    if (dropIfCongested && this.ws.bufferedAmount > 4096) return false;
    try {
      this.ws.send(encodePublish(topic, payload));
      return true;
    } catch {
      return false;
    }
  }

  public close(): void {
    this.closed = true;
    this.ready = false;
    this.clearTimers();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onopen = sock.onmessage = sock.onerror = sock.onclose = null;
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(DISCONNECT);
        } catch {
          // ignore
        }
      }
      try {
        sock.close();
      } catch {
        // ignore
      }
    }
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private connect(): void {
    if (this.closed) return;
    this.ready = false;
    this.rxBuf = new Uint8Array(0);

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url, ['mqtt']);
    } catch {
      this.scheduleReconnect();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      try {
        ws.send(encodeConnect(randomClientId(), 30));
      } catch {
        ws.close();
      }
    };

    ws.onmessage = (ev) => {
      if (this.closed || this.ws !== ws) return;
      if (!(ev.data instanceof ArrayBuffer)) return;
      this.appendBytes(new Uint8Array(ev.data));
      this.parseBuffer(ws);
    };

    ws.onerror = () => {
      // onclose handles cleanup & retry
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasReady = this.ready;
      this.ready = false;
      this.ws = null;
      this.clearTimers();
      if (wasReady) this.onDisconnect?.();
      if (!this.closed) this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer !== null) return;
    const delay = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 1.8, 15000);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private appendBytes(chunk: Uint8Array<ArrayBuffer>): void {
    if (this.rxBuf.length === 0) {
      this.rxBuf = chunk;
      return;
    }
    const merged = new Uint8Array(this.rxBuf.length + chunk.length);
    merged.set(this.rxBuf, 0);
    merged.set(chunk, this.rxBuf.length);
    this.rxBuf = merged;
  }

  private parseBuffer(ws: WebSocket): void {
    let offset = 0;
    while (offset + 2 <= this.rxBuf.length) {
      const firstByte = this.rxBuf[offset];
      const pktType = (firstByte >> 4) & 0x0f;

      // Decode variable byte Remaining Length
      let multiplier = 1;
      let remLen = 0;
      let pos = offset + 1;
      let completeVarInt = false;
      while (pos < this.rxBuf.length) {
        const encodedByte = this.rxBuf[pos++];
        remLen += (encodedByte & 0x7f) * multiplier;
        if ((encodedByte & 0x80) === 0) {
          completeVarInt = true;
          break;
        }
        multiplier *= 128;
        if (multiplier > 128 * 128 * 128) {
          // Malformed packet — force reconnect
          ws.close();
          return;
        }
      }

      if (!completeVarInt) break;
      const totalLen = (pos - offset) + remLen;
      if (remLen > 1024 * 1024) {
        ws.close();
        return;
      }
      if (offset + totalLen > this.rxBuf.length) break;

      const bodyStart = pos;
      const bodyEnd = offset + totalLen;
      offset = bodyEnd;

      this.handlePacket(firstByte, pktType, this.rxBuf.subarray(bodyStart, bodyEnd), ws);
      if (this.closed || this.ws !== ws) return;
    }

    if (offset > 0) {
      this.rxBuf = offset >= this.rxBuf.length ? new Uint8Array(0) : this.rxBuf.slice(offset);
    }
  }

  private handlePacket(firstByte: number, pktType: number, body: Uint8Array, ws: WebSocket): void {
    // CONNACK
    if (pktType === 2) {
      if (body.length < 2) return;
      const returnCode = body[1];
      if (returnCode !== 0) {
        console.warn(`[TankNet] Broker ${this.url} refused connect (code ${returnCode})`);
        ws.close();
        return;
      }
      this.retryMs = 1500;
      // Subscribe to room topics
      const pid = this.packetId++;
      if (this.packetId > 65000) this.packetId = 1;
      try {
        ws.send(encodeSubscribe(pid, this.topics));
      } catch {
        ws.close();
        return;
      }
      // Start keepalive ping every 20s
      this.clearTimers();
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(PINGREQ);
          } catch {
            // ignore
          }
        }
      }, 20000);
      return;
    }

    // SUBACK — broker subscription is now live and ready for pub/sub!
    if (pktType === 9) {
      if (!this.ready) {
        this.ready = true;
        this.onConnect?.();
      }
      return;
    }

    // PUBLISH
    if (pktType === 3) {
      if (body.length < 2) return;
      const qos = (firstByte >> 1) & 0x03;
      const topicLen = (body[0] << 8) | body[1];
      let cursor = 2 + topicLen;
      if (cursor > body.length) return;
      const topic = decoder.decode(body.subarray(2, cursor));
      if (qos > 0) {
        cursor += 2; // skip packet identifier
        if (cursor > body.length) return;
      }
      const payload = decoder.decode(body.subarray(cursor));
      try {
        this.onMessage(topic, payload);
      } catch {
        // ignore handler errors
      }
    }
  }
}

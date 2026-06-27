// WebSocket transport for agame multiplayer (presence + chat).
// Pure transport: connect, auto-reconnect, JSON send/receive. No game logic here.

export interface NetPlayer {
  id: string;
  nickname: string;
  character: string;
  pet: string | null;
  x: number;
  z: number;
  facing: number;
  anim: string;
}

export interface NetStateUpdate {
  id: string;
  x: number;
  z: number;
  facing: number;
  anim: string;
}

export interface NetChat {
  id: string;
  nickname: string;
  text: string;
  ts: number;
}

export interface NetIdentity {
  id: string;
  nickname: string;
  character: string;
  pet?: string | null;
  x?: number;
  z?: number;
  facing?: number;
}

export interface NetClientOptions {
  url: string;
  identity: NetIdentity;
  onWelcome?: (players: NetPlayer[], youId: string) => void;
  onJoin?: (player: NetPlayer) => void;
  onState?: (state: NetStateUpdate) => void;
  onLeave?: (id: string) => void;
  onChat?: (chat: NetChat) => void;
  onStatus?: (connected: boolean) => void;
}

export class NetClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private reconnectDelay = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private identity: NetIdentity;

  constructor(private opts: NetClientOptions) {
    this.identity = { ...opts.identity };
    this.connect();
  }

  private connect() {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.opts.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectDelay = 1000;
      this.opts.onStatus?.(true);
      // Announce ourselves (also re-announces after a reconnect).
      this.raw({ type: 'join', ...this.identity });
    };

    ws.onmessage = (ev) => {
      let msg: any;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
      } catch {
        return;
      }
      switch (msg?.type) {
        case 'welcome':
          this.opts.onWelcome?.(msg.players ?? [], msg.you);
          break;
        case 'join':
          if (msg.player) this.opts.onJoin?.(msg.player);
          break;
        case 'state':
          this.opts.onState?.(msg);
          break;
        case 'leave':
          if (msg.id) this.opts.onLeave?.(msg.id);
          break;
        case 'chat':
          this.opts.onChat?.(msg);
          break;
      }
    };

    ws.onclose = () => {
      this.opts.onStatus?.(false);
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  private scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.6, 10000);
      this.connect();
    }, this.reconnectDelay);
  }

  private raw(obj: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  // Throttled local-player state (position/facing/animation).
  sendState(x: number, z: number, facing: number, anim: string) {
    this.identity.x = x;
    this.identity.z = z;
    this.identity.facing = facing;
    this.raw({ type: 'state', x, z, facing, anim });
  }

  sendChat(text: string) {
    this.raw({ type: 'chat', text });
  }

  // Update identity (e.g. nickname or character change) and re-announce.
  updateIdentity(partial: Partial<NetIdentity>) {
    this.identity = { ...this.identity, ...partial };
    this.raw({ type: 'join', ...this.identity });
  }

  isConnected() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  close() {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
  }
}

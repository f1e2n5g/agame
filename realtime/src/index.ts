/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers';

export interface Env {
  WORLD_ROOM: DurableObjectNamespace<WorldRoom>;
}

// Per-connection identity + latest state, persisted on the socket so it survives
// Durable Object hibernation (serializeAttachment / deserializeAttachment).
interface PlayerAttachment {
  id: string;
  nickname: string;
  character: string; // knight | mage | rogue | barbarian
  pet: string | null;
  x: number;
  z: number;
  facing: number;
  anim: string; // idle | run | jump | attack
}

const MAX_PLAYERS = 40; // bound free-tier usage per room
const ALLOWED_ANIM = new Set(['idle', 'run', 'jump', 'attack', 'wave']);

const clampNum = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const clampStr = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' ? v.slice(0, max) : fallback;

export class WorldRoom extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    if (this.ctx.getWebSockets().length >= MAX_PLAYERS) {
      return new Response('room full', { status: 503 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Hibernatable accept: the DO can evict from memory while sockets stay open.
    this.ctx.acceptWebSocket(server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    switch (msg?.type) {
      case 'join':
        return this.onJoin(ws, msg);
      case 'state':
        return this.onState(ws, msg);
      case 'chat':
        return this.onChat(ws, msg);
      default:
        return;
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.onLeave(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.onLeave(ws);
  }

  // ----- handlers ---------------------------------------------------------

  private onJoin(ws: WebSocket, msg: any) {
    const att: PlayerAttachment = {
      id: clampStr(msg.id, 64) || crypto.randomUUID(),
      nickname: clampStr(msg.nickname, 24) || '冒險者',
      character: clampStr(msg.character, 16) || 'knight',
      pet: msg.pet ? clampStr(msg.pet, 32) : null,
      x: clampNum(msg.x),
      z: clampNum(msg.z, 10),
      facing: clampNum(msg.facing),
      anim: 'idle',
    };
    ws.serializeAttachment(att);

    // Send the newcomer a snapshot of everyone already here.
    const others: PlayerAttachment[] = [];
    for (const peer of this.ctx.getWebSockets()) {
      if (peer === ws) continue;
      const a = peer.deserializeAttachment() as PlayerAttachment | null;
      if (a) others.push(a);
    }
    this.send(ws, { type: 'welcome', you: att.id, players: others });

    // Tell everyone else a new player joined.
    this.broadcast(ws, { type: 'join', player: att });
  }

  private onState(ws: WebSocket, msg: any) {
    const att = ws.deserializeAttachment() as PlayerAttachment | null;
    if (!att) return;
    att.x = clampNum(msg.x, att.x);
    att.z = clampNum(msg.z, att.z);
    att.facing = clampNum(msg.facing, att.facing);
    const anim = clampStr(msg.anim, 12);
    att.anim = ALLOWED_ANIM.has(anim) ? anim : 'idle';
    ws.serializeAttachment(att);

    this.broadcast(ws, {
      type: 'state',
      id: att.id,
      x: att.x,
      z: att.z,
      facing: att.facing,
      anim: att.anim,
    });
  }

  private onChat(ws: WebSocket, msg: any) {
    const att = ws.deserializeAttachment() as PlayerAttachment | null;
    if (!att) return;
    const text = clampStr(msg.text, 200).trim();
    if (!text) return;
    // Broadcast to everyone (including sender) so all clients render identically.
    this.broadcastAll({ type: 'chat', id: att.id, nickname: att.nickname, text, ts: Date.now() });
  }

  private onLeave(ws: WebSocket) {
    const att = ws.deserializeAttachment() as PlayerAttachment | null;
    if (att) this.broadcast(ws, { type: 'leave', id: att.id });
  }

  // ----- helpers ----------------------------------------------------------

  private send(ws: WebSocket, obj: unknown) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      /* socket closing */
    }
  }

  private broadcast(except: WebSocket, obj: unknown) {
    const data = JSON.stringify(obj);
    for (const peer of this.ctx.getWebSockets()) {
      if (peer === except) continue;
      try {
        peer.send(data);
      } catch {
        /* ignore */
      }
    }
  }

  private broadcastAll(obj: unknown) {
    const data = JSON.stringify(obj);
    for (const peer of this.ctx.getWebSockets()) {
      try {
        peer.send(data);
      } catch {
        /* ignore */
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9_-]{1,32})$/);
    if (match) {
      const id = env.WORLD_ROOM.idFromName(match[1]);
      const stub = env.WORLD_ROOM.get(id);
      return stub.fetch(request);
    }
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('agame realtime ok', { status: 200 });
    }
    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

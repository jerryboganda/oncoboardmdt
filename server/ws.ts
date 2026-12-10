import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { getSession } from './auth';
import { canReadRoom, canReadRoomCase, isRadiologist, loadMeeting, visibleMeeting } from './access';
import type { Clinician, MdtMeeting, PresenceMember, PresenterSyncState } from '../src/types';

interface ClientMeta {
  ws: WebSocket;
  roomId: string;
  member: PresenceMember;
  token: string;
}

// Cloudflare drops idle WebSockets after ~100 s, so ping well inside that window.
const HEARTBEAT_MS = 30_000;

class RealtimeBoardHub {
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, Set<ClientMeta>>();
  private presenterState = new Map<string, PresenterSyncState>();
  private alive = new WeakSet<WebSocket>();

  public attach(server: Server): void {
    // Clients only ever send small presenter-sync frames.
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

    const heartbeat = setInterval(() => {
      this.recheckAccess();
      for (const ws of this.wss?.clients ?? []) {
        if (!this.alive.has(ws)) {
          ws.terminate();
          continue;
        }
        this.alive.delete(ws);
        ws.ping();
      }
    }, HEARTBEAT_MS);
    heartbeat.unref();

    server.on('upgrade', (req: IncomingMessage, socket, head) => {
      // A reset socket would otherwise throw an unhandled 'error' event while we await the session lookup.
      socket.on('error', () => undefined);
      this.handleUpgrade(req, socket, head).catch((err) => {
        console.error('[ws] Upgrade failed:', err);
        socket.destroy();
      });
    });
  }

  // Stops accepting work on shutdown so open sockets cannot hold the process until the forced exit.
  public closeAll(): void {
    for (const ws of this.wss?.clients ?? []) ws.close(1001);
  }

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    // A malformed Host header makes URL() throw; that is a bad request, not a crash.
    let reqUrl: URL;
    try { reqUrl = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`); }
    catch { socket.destroy(); return; }
    if (reqUrl.pathname !== '/ws') {
      // Dev leaves other upgrades to Vite HMR; in production nothing else answers, so a stray socket would hang open forever.
      if (process.env.NODE_ENV === 'production') socket.destroy();
      return;
    }

    const token = reqUrl.searchParams.get('token');
    const roomId = (reqUrl.searchParams.get('room') || 'global').slice(0, 96);
    let session: Awaited<ReturnType<typeof getSession>> = null;
    try {
      session = await getSession(token);
    } catch (err) {
      console.error('[ws] Session lookup failed:', err);
    }

    if (socket.destroyed) return;
    if (!session || session.clinician.mustChangePassword || !await canReadRoom(session.clinician, roomId).catch(() => false)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    this.wss?.handleUpgrade(req, socket, head, (ws) => {
      void this.registerClient(ws, roomId, session!.token, session!.clinician, {
        clinicianId: session!.clinician.id,
        fullName: session!.clinician.fullName,
        specialty: session!.clinician.specialty,
        joinedAt: new Date().toISOString(),
      });
    });
  }

  private async registerClient(ws: WebSocket, roomId: string, token: string, actor: Clinician, member: PresenceMember): Promise<void> {
    const client: ClientMeta = { ws, roomId, token, member };
    this.alive.add(ws);
    ws.on('pong', () => this.alive.add(ws));
    // Without a listener an 'error' event (e.g. an oversized frame) is an uncaught exception that kills the process.
    ws.on('error', (err) => {
      console.warn('[ws] Client error:', err.message);
      ws.terminate();
    });
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new Set());
    }
    this.rooms.get(roomId)!.add(client);

    ws.on('message', (raw) => {
      void this.receive(client, raw.toString()).catch(() => undefined);
    });

    ws.on('close', () => {
      const set = this.rooms.get(roomId);
      if (set) {
        set.delete(client);
        if (set.size === 0) {
          this.rooms.delete(roomId);
        } else {
          this.broadcastPresence(roomId);
        }
      }
    });

    try {
      const current = this.presenterState.get(roomId);
      const presenterSync = current && await canReadRoomCase(actor, roomId, current.caseId) ? current : null;
      if (!await this.authorized(client)) return;
      this.send(ws, { type: 'room:init', roomId, presence: this.getPresenceList(roomId), presenterSync });
      this.broadcastPresence(roomId);
    } catch {
      ws.close(1011);
    }
  }

  private async receive(client: ClientMeta, raw: string): Promise<void> {
    const message = JSON.parse(raw);
    if (message.type !== 'presenter:sync' || !message.payload || !client.roomId.startsWith('meeting:')) return;
    const actor = await this.authorized(client);
    if (!actor || !isRadiologist(actor)) return;
    const meeting = await loadMeeting(client.roomId.slice(8));
    const { caseId, sliceIndex, windowCenter, windowWidth } = message.payload;
    if (!meeting || meeting.archivedAt || meeting.roomStatus !== 'Live'
      || meeting.activeCaseId !== caseId || !meeting.agenda.some((item) => item.caseId === caseId && item.presenterId === actor.id)
      || !await canReadRoomCase(actor, client.roomId, caseId)
      || !Number.isInteger(sliceIndex) || sliceIndex < 0 || !Number.isFinite(windowCenter)
      || !Number.isFinite(windowWidth) || windowWidth <= 0) return;
    const sync: PresenterSyncState = { meetingId: meeting.id, caseId, sliceIndex, windowCenter, windowWidth,
      presenterName: actor.fullName, updatedAt: new Date().toISOString() };
    this.presenterState.set(client.roomId, sync);
    await this.broadcast(client.roomId, { type: 'presenter:sync', payload: sync });
  }

  private async authorized(client: ClientMeta): Promise<Clinician | null> {
    const session = await getSession(client.token);
    if (session && !session.clinician.mustChangePassword && await canReadRoom(session.clinician, client.roomId)) return session.clinician;
    client.ws.close(session ? 4403 : 4401);
    return null;
  }

  public disconnectClinician(id: string): void {
    for (const clients of this.rooms.values()) {
      for (const client of clients) {
        if (client.member.clinicianId === id) client.ws.close(4401);
      }
    }
  }

  public recheckAccess(invalidateWorkspace = false): void {
    for (const clients of this.rooms.values()) {
      for (const client of clients) {
        void this.authorized(client).then((actor) => {
          if (actor && invalidateWorkspace) client.ws.close(4403);
        }).catch(() => client.ws.close(1011));
      }
    }
  }

  public clearPresenter(roomId: string): void {
    this.presenterState.delete(roomId);
  }

  private getPresenceList(roomId: string): PresenceMember[] {
    const set = this.rooms.get(roomId);
    if (!set) return [];
    const dedup = new Map<string, PresenceMember>();
    for (const client of set) {
      dedup.set(client.member.clinicianId, client.member);
    }
    return Array.from(dedup.values());
  }

  private broadcastPresence(roomId: string): void {
    void this.broadcast(roomId, {
      type: 'presence:update',
      roomId,
      presence: this.getPresenceList(roomId),
    });
  }

  public async broadcast(roomId: string, event: Record<string, unknown>): Promise<void> {
    const clients = this.rooms.get(roomId);
    if (!clients) return;
    await Promise.all([...clients].map(async (client) => {
      try {
        const actor = await this.authorized(client);
        if (!actor) return;
        const payload = event.payload as { caseId?: string | null } | undefined;
        if (event.type === 'meeting:updated') {
          const meeting = event.payload as MdtMeeting;
          this.send(client.ws, { ...event, payload: await visibleMeeting(actor, meeting) });
          return;
        }
        if (payload && 'caseId' in payload && !await canReadRoomCase(actor, roomId, payload.caseId ?? null)) return;
        if (event.type === 'presenter:sync' && this.presenterState.get(roomId) !== payload) return;
        this.send(client.ws, event);
      } catch {
        client.ws.close(1011);
      }
    }));
  }

  private send(ws: WebSocket, event: Record<string, unknown>): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }
}

export const boardHub = new RealtimeBoardHub();

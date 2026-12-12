import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConnectedSocket, MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { DbService } from '../db/db.service';

const cookie = (h: string | undefined, name: string) => (h ?? '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='))?.slice(name.length + 1);

/** Real-time order updates. Sockets authenticate with the same httpOnly access-token cookie; a customer may only join rooms of their own orders. */
@Injectable()
@WebSocketGateway({ path: '/socket.io', namespace: '/live', cors: { origin: (process.env.WEB_ORIGIN || 'http://localhost:3000').split(','), credentials: true } })
export class LiveGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;
  constructor(private readonly jwt: JwtService, private readonly db: DbService) {}

  async handleConnection(s: Socket) {
    try { const t = cookie(s.handshake.headers.cookie, 'access_token') ?? (typeof s.handshake.auth?.token === 'string' ? s.handshake.auth.token : undefined); const p = await this.jwt.verifyAsync(t!); s.data.userId = p.sub; }
    catch { s.disconnect(true); }
  }

  @SubscribeMessage('watch')
  async watch(@ConnectedSocket() s: Socket, @MessageBody() orderId: string) {
    if (!s.data.userId || typeof orderId !== 'string') return { ok: false };
    const o = await this.db.one(`SELECT 1 FROM orders WHERE id::text=$1 AND user_id=$2`, [orderId, s.data.userId]).catch(() => null);
    if (!o) return { ok: false };
    await s.join(`order:${orderId}`); return { ok: true };
  }

  emit(orderId: string, event: string, payload: unknown) { this.server?.to(`order:${orderId}`).emit(event, payload); }
}

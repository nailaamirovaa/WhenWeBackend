import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ConfigService } from '@nestjs/config';
import { SignedTokenService } from '../../common/tokens/signed-token.service';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Realtime gateway (§6). Rooms are `event:{id}` and `group:{id}`.
 * App clients authenticate with the normal access JWT; the tokenless web RSVP
 * page authenticates with a short-lived signed token scoped to one event.
 */
@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: true, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger('RealtimeGateway');

  constructor(
    private readonly jwtService: JwtService,
    private readonly signedTokenService: SignedTokenService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    const token = (client.handshake.auth?.token ?? client.handshake.query?.token) as
      string | undefined;

    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      // App client: full access JWT — may join any room it has access to via `join`.
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, {
        secret: this.config.get<string>('jwt.accessSecret'),
      });
      (client.data as any).userId = payload.sub;
      (client.data as any).scope = 'app';
      return;
    } catch {
      // fall through to web-token check
    }

    try {
      const payload = this.signedTokenService.verify<{ event_id: string }>(token);
      (client.data as any).scope = 'web';
      (client.data as any).eventId = payload.event_id;
      await client.join(`event:${payload.event_id}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`disconnect ${client.id}`);
  }

  @SubscribeMessage('join')
  async onJoin(client: Socket, data: { event_id?: string; group_id?: string }) {
    const scope = (client.data as any).scope;
    if (scope !== 'app') {
      // web scope is auto-joined to its single event room on connect
      return;
    }
    const userId = (client.data as any).userId as string;

    if (data.event_id) {
      const event = await this.prisma.event.findUnique({ where: { id: data.event_id } });
      if (event) {
        const membership = await this.prisma.membership.findFirst({
          where: { groupId: event.groupId, userId, status: 'active' },
        });
        if (membership) await client.join(`event:${data.event_id}`);
      }
    }

    if (data.group_id) {
      const membership = await this.prisma.membership.findFirst({
        where: { groupId: data.group_id, userId, status: 'active' },
      });
      if (membership) await client.join(`group:${data.group_id}`);
    }
  }

  emitToEvent(eventId: string, message: string, data: unknown) {
    this.server.to(`event:${eventId}`).emit(message, data);
  }

  emitToGroup(groupId: string, message: string, data: unknown) {
    this.server.to(`group:${groupId}`).emit(message, data);
  }
}

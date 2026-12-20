import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Service } from './websock.service';
import { Socket } from 'socket.io';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { WebsocketSubscriber } from './websock.types';
import { ACCESS_COOKIE, getCookie } from 'src/auth/auth.cookies';

const WS_ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ??
  'http://localhost:3000,https://dinespace.mu-bin.dev'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

@WebSocketGateway({
  cors: {
    origin: WS_ALLOWED_ORIGINS,
    credentials: true,
  },
})
export class WebsockGateway implements OnGatewayConnection, OnGatewayDisconnect {
  constructor(
    private readonly websock: Service,
    private readonly configService: ConfigService,
    private jwt: JwtService,
  ) {}

  @SubscribeMessage('message')
  handleMessage(client: Socket, payload: unknown): string {
    void client;
    void payload;
    return 'Hello world!';
  }

  handleConnection(@ConnectedSocket() socket: Socket): boolean {
    try {
      const token = getCookie(socket.handshake, ACCESS_COOKIE);
      if (!token) {
        socket.disconnect();
        return false;
      }

      const payload = this.jwt.verify(token, {
        secret: this.configService.get<string>('secretjwtkey')!,
        issuer: 'dinespace-api',
        audience: 'dinespace-web',
      }) as {
        sub?: string;
        id?: string;
        email?: string;
        role?: string;
        type?: string;
      };

      if (payload.type && payload.type !== 'access') {
        socket.disconnect();
        return false;
      }

      const userId = payload.sub ?? payload.id;
      if (!userId) {
        socket.disconnect();
        return false;
      }

      socket.data.user = {
        id: userId,
        sub: userId,
        email: payload.email,
        role: payload.role,
      };
      return true;
    } catch {
      socket.disconnect();
      return false;
    }
  }

  handleDisconnect(@ConnectedSocket() socket: Socket) {
    this.websock.removeSubs(socket.id);
  }

  @SubscribeMessage('subscribeRestaurant')
  handleSubscribeRestaurant(
    client: Socket,
    payload: { resturantId: string },
  ) {
    const userId = client.data.user?.sub ?? client.data.user?.id;
    if (!userId || !payload?.resturantId) {
      return {
        success: false,
        message: 'User and restaurant are required',
      };
    }

    const subscriber: WebsocketSubscriber = {
      socketId: client.id,
      userId: String(userId),
      resturantId: String(payload.resturantId),
      socket: client,
    };

    this.websock.addSubs(subscriber);
    return {
      success: true,
      message: 'Subscribed to restaurant',
    };
  }
}

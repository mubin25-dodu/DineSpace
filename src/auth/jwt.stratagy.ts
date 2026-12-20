import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { ACCESS_COOKIE, getCookie } from './auth.cookies';
import { UserService } from 'src/user/user.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private configService: ConfigService,
    private readonly userService: UserService,
  ) {
    super({
      jwtFromRequest: (request) => getCookie(request, ACCESS_COOKIE) ?? null,
      secretOrKey: configService.get<string>('secretjwtkey')!,
      issuer: 'dinespace-api',
      audience: 'dinespace-web',
      ignoreExpiration: false,
    });
  }

  async validate(payload: {
    sub?: string;
    type?: string;
    authVersion?: number;
  }) {
    if (payload.type !== 'access' || !payload.sub) return false;
    const user = await this.userService.FIndbyid(String(payload.sub));
    if (
      !user.Success ||
      !user.Data ||
      user.Data.authVersion !== payload.authVersion
    ) {
      return false;
    }
    return {
      userId: user.Data.id,
      email: user.Data.email,
      role: user.Data.role,
    };
  }
}

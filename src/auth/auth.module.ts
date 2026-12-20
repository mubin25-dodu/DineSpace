import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { varification } from './Entity/verification.entity';
import { AuthSession } from './Entity/auth-session.entity';
import { users } from 'src/user/Entity/users.entity';
import { UserModule } from 'src/user/user.module';
import { ResturantModule } from 'src/resturant/resturant.module';
import { MailService } from 'src/mail/mail.service';
import { JwtStrategy } from './jwt.stratagy';
import { PassportModule } from '@nestjs/passport';
import { jwtGuard } from './jwtGuard.guard';
import { ConfigService } from '@nestjs/config';
import { RolesGuard } from './Role/Roles.Guard';
import { VerificationRequestModule } from 'src/verification-request/verification-request.module';
import { CsrfGuard } from './csrf.guard';
import { ACCESS_TOKEN_TTL } from './auth.constants';

@Module({
  imports: [
    TypeOrmModule.forFeature([varification, AuthSession, users]),
    UserModule,
    ResturantModule,
    PassportModule,
    VerificationRequestModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('secretjwtkey'),
        signOptions: {
          expiresIn: ACCESS_TOKEN_TTL,
          issuer: 'dinespace-api',
          audience: 'dinespace-web',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MailService,
    JwtStrategy,
    jwtGuard,
    RolesGuard,
    CsrfGuard,
  ],
  exports: [JwtModule, CsrfGuard],
})
export class AuthModule {}

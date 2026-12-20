import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { loginPartialDto } from './DTO/PartialLogin.dto';
import { Result } from 'src/SharedServices/Result';
import { randomUUID } from 'crypto';
import { RegistrationDto } from './DTO/Registration.Dto';
import { UserService } from 'src/user/user.service';
import { ResturantService } from 'src/resturant/resturant.service';
import { loginDto } from './DTO/Login.Dto';
import { InjectRepository } from '@nestjs/typeorm';
import { varification } from './Entity/verification.entity';
import { AuthSession } from './Entity/auth-session.entity';
import { MailService } from 'src/mail/mail.service';
import * as bcrypt from 'bcrypt';
import { IsNull, Repository } from 'typeorm';
import { users } from 'src/user/Entity/users.entity';
import { VerificationRequestService } from 'src/verification-request/verification-request.service';
import { VerificationType } from 'src/verification-request/Enum/verification-type.enum';
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  REFRESH_COOKIE,
  cookieDomain,
  cookieName,
  getCookie,
  hashToken,
  hashesMatch,
  randomCsrfToken,
} from './auth.cookies';
import {
  ACCESS_TOKEN_TTL,
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL,
  REFRESH_TOKEN_TTL_MS,
} from './auth.constants';

type AuthTokensResult<T> = {
  response: T;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
};

type RefreshTokenPayload = {
  sub: string;
  sid: string;
  authVersion: number;
  type: 'refresh';
};

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(varification)
    private readonly varRepo: Repository<varification>,
    @InjectRepository(AuthSession)
    private readonly sessionRepo: Repository<AuthSession>,
    @InjectRepository(users)
    private readonly usersRepo: Repository<users>,
    private jwt: JwtService,
    private readonly mailservice: MailService,
    private userService: UserService,
    private ResturantService: ResturantService,
    private readonly verificationRequestService: VerificationRequestService,
  ) {}

    async mailverification(data:loginPartialDto) : Promise<Result<loginPartialDto>>{
        const result = new Result<loginPartialDto>();
        if(!data.email){
            result.Success = false;
            result.Message = 'Email is required';
            result.Data = data;
            return result;
        }
        data.email = data.email.toLowerCase();
        if((await this.userService.FIndbyemail(data.email)).Success){
            result.Message = "the email is already registred as a user";
            result.Success = false;
            return result;
        }
        if((await this.ResturantService.Findbyemail(data.email)).Success){
            result.Message = "the email is already registred as a resturent";
            result.Success = false;
            return result;
        }
        const check = await this.varRepo.findOne({where:{email:data.email}});
        let create;

        if(check!==null){
            const cooldownUntil = new Date(check.sendAt).getTime() + 60 * 60 * 1000;
            if(Date.now() < cooldownUntil){
                result.Success = false;
                result.Message = 'Please wait 1 hour before requesting again';
                result.Data = data;
                return result;
            }

            check.uid = randomUUID();
            check.sendAt = new Date();
            create = await this.varRepo.save(check);
        } else {
            create = await this.varRepo.save({
                email: data.email,
                uid: randomUUID(),
                sendAt: new Date(),
            });
        }

        if(create){
            const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
            const verificationLink = `${frontendUrl}/registration/${create.uid}`;
            const obj = {
                recipients:[data.email],
                subject:"Verify Your Mail For DiseSpace",
                html:`
                    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222; padding: 24px; background-color: #f6f7fb;">
                        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 32px; border: 1px solid #e5e7eb;">
                            <h2 style="margin-top: 0; color: #111827;">Verify your email address</h2>
                            <p>Thank you for requesting registration for DineSpace.</p>
                            <p>Click the button below to continue your registration:</p>
                            <p style="margin: 32px 0;">
                                <a href="${verificationLink}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">Click here to register</a>
                            </p>
                            ${verificationLink}
                            <p>If you have not requested this, just ignore this email.</p>
                        </div>
                    </div>
                `,
                text:[
                    `Click here to register: ${verificationLink}`,
                    'If you have not requested this, just ignore this email.'
                ],
            };
            await this.mailservice.sendmail(obj);
            result.Message="mail send...";
            result.Data = data;
            return result;
        }
        result.Message="Could'nt send mail try again";
        result.Data = data;
        result.Success = false;
        return result;
    }

    async register( uid:string , data:RegistrationDto):Promise<Result<RegistrationDto>>{
        const result = new Result<RegistrationDto>();
        data.email = data.email.toLowerCase();
        data.resturantemail = data.resturantemail.toLowerCase();
        const checkuid = await this.varRepo.findOne({where:{uid:uid , email:data.email}});
        if(checkuid != null){
            const hashpassword = await bcrypt.hash(data.password , 10);
            data.password = hashpassword;
            
            const adduser = await this.userService.adduser(data);
            if(adduser.Success){
                await this.varRepo.remove(checkuid);
                data.ownerid = adduser.Data!.id || '';
                const resturant = await this.ResturantService.addresturant(data);
                if(resturant.Success){
                    result.Data = data;
                    result.Message = "User and resturant Registered";
                    return result;
                }
                result.Success = false;
                result.Message = "User Created Succesfully But Could Not Create the resturant , Resturent Email already in use or Phone number already in use";
                result.Data = data;
                return result;
            }
            result.Success = false;
            result.Message = adduser.Message;
            result.Data = data;
            return result;
        }
        result.Success= false;
        result.Message = "Register Your email First or enter the right email";
        result.Data = data;
        return result;
    }

    async login(
        data: loginDto,
        request?: Request,
    ): Promise<
        | AuthTokensResult<Result<Omit<users, 'password' | 'resturants'>>>
        | Result<loginDto | Omit<users, 'password' | 'resturants'>>
    > {
        const result = new Result<loginDto | Omit<users, 'password' | 'resturants'>>();
        data.email = data.email.toLowerCase();
        const getuser = await this.userService.FIndbyemail(data.email);
        if (getuser.Success && getuser.Data) {
            const storedHash = getuser.Data.password;
            if (!storedHash) {
                result.Message = 'User password not available';
                result.Success = false;
                result.Data = data;
                return result;
            }

            const isvalidpass = await bcrypt.compare(
                data.password,
                storedHash,
            );

            if (!isvalidpass) {
                result.Message = 'Wrong Password';
                result.Success = false;
                result.Data = data;
                return result;
            }

            const {
                password: _password,
                resturants: _resturants,
                ...publicUser
            } = getuser.Data;
            const successResult = new Result<
                Omit<users, 'password' | 'resturants'>
            >();
            successResult.Data = publicUser;
            successResult.Message = 'Success';
            successResult.Success = true;

            const tokens = await this.issueSession(getuser.Data, request);
            return {
                response: successResult,
                ...tokens,
            };
        }
        result.Message = getuser.Message;
        result.Data = data;
        result.Success = false;
        return result;
    }

    private refreshSecret(): string {
        const secret = process.env.JWT_REFRESH_SECRET?.trim();
        if (!secret || secret.length < 32) {
            throw new InternalServerErrorException(
                'JWT_REFRESH_SECRET must be configured with at least 32 characters',
            );
        }
        return secret;
    }

    private async issueSession(
        user: users,
        request?: Request,
    ): Promise<Omit<AuthTokensResult<never>, 'response'>> {
        const sessionId = randomUUID();
        const authVersion = user.authVersion ?? 1;

        const accessToken = await this.jwt.signAsync(
            {
                sub: user.id,
                id: user.id,
                email: user.email,
                role: user.role,
                authVersion,
                type: 'access',
            },
            {
                expiresIn: ACCESS_TOKEN_TTL,
                issuer: 'dinespace-api',
                audience: 'dinespace-web',
            },
        );

        const refreshToken = await this.jwt.signAsync(
            {
                sub: user.id,
                sid: sessionId,
                authVersion,
                type: 'refresh',
            } satisfies RefreshTokenPayload,
            {
                secret: this.refreshSecret(),
                expiresIn: REFRESH_TOKEN_TTL,
                issuer: 'dinespace-api',
                audience: 'dinespace-web',
            },
        );

        const forwardedFor = request?.headers['x-forwarded-for'];
        const rawIp =
            (Array.isArray(forwardedFor)
                ? forwardedFor[0]
                : forwardedFor?.split(',')[0]?.trim()) ??
            request?.ip ??
            '';
        const userAgentHeader = request?.headers['user-agent'];
        const userAgent =
            typeof userAgentHeader === 'string'
                ? userAgentHeader.slice(0, 512)
                : null;

        const session = this.sessionRepo.create({
            id: sessionId,
            userId: user.id,
            refreshTokenHash: hashToken(refreshToken),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
            revokedAt: null,
            lastUsedAt: new Date(),
            userAgent,
            ipHash: rawIp ? hashToken(rawIp) : null,
        });
        await this.sessionRepo.save(session);

        return {
            accessToken,
            refreshToken,
            csrfToken: randomCsrfToken(),
        };
    }

    async refresh(
        request: Request,
    ): Promise<AuthTokensResult<Result<{ userId: string; email: string; role: string }>>> {
        const refreshToken = getCookie(request, REFRESH_COOKIE);
        if (!refreshToken) {
            throw new UnauthorizedException('Refresh token missing');
        }

        let payload: RefreshTokenPayload;
        try {
            payload = await this.jwt.verifyAsync<RefreshTokenPayload>(
                refreshToken,
                {
                    secret: this.refreshSecret(),
                    issuer: 'dinespace-api',
                    audience: 'dinespace-web',
                },
            );
        } catch {
            throw new UnauthorizedException('Invalid or expired refresh token');
        }

        if (payload.type !== 'refresh' || !payload.sub || !payload.sid) {
            throw new UnauthorizedException('Invalid refresh token payload');
        }

        const session = await this.sessionRepo.findOne({
            where: { id: payload.sid },
        });
        const presentedHash = hashToken(refreshToken);

        if (
            !session ||
            session.userId !== payload.sub ||
            session.revokedAt !== null ||
            !hashesMatch(session.refreshTokenHash, presentedHash)
        ) {
            await this.sessionRepo.update(
                { userId: payload.sub, revokedAt: IsNull() },
                { revokedAt: new Date() },
            );
            throw new UnauthorizedException('Refresh session revoked');
        }

        if (session.expiresAt.getTime() <= Date.now()) {
            session.revokedAt = new Date();
            await this.sessionRepo.save(session);
            throw new UnauthorizedException('Refresh session expired');
        }

        const user = await this.usersRepo.findOne({
            where: { id: payload.sub },
        });
        if (!user || (user.authVersion ?? 1) !== payload.authVersion) {
            session.revokedAt = new Date();
            await this.sessionRepo.save(session);
            throw new UnauthorizedException('Session invalidated');
        }

        session.revokedAt = new Date();
        session.lastUsedAt = new Date();
        await this.sessionRepo.save(session);

        const tokens = await this.issueSession(user, request);
        const response = new Result<{
            userId: string;
            email: string;
            role: string;
        }>();
        response.Success = true;
        response.Message = 'Session refreshed';
        response.Data = {
            userId: user.id,
            email: user.email,
            role: user.role,
        };

        return {
            response,
            ...tokens,
        };
    }

    async logout(request: Request): Promise<void> {
        const refreshToken = getCookie(request, REFRESH_COOKIE);
        if (!refreshToken) return;

        try {
            const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(
                refreshToken,
                {
                    secret: this.refreshSecret(),
                    issuer: 'dinespace-api',
                    audience: 'dinespace-web',
                },
            );
            if (payload.sid) {
                await this.sessionRepo.update(
                    { id: payload.sid, revokedAt: IsNull() },
                    { revokedAt: new Date() },
                );
            }
        } catch {
            // Best-effort revocation; cookies are still cleared by controller
        }
    }

    private buildCookieOptions(
        name: string,
        path: string,
        httpOnly: boolean,
        maxAge?: number,
    ): CookieOptions {
        const isProd = process.env.NODE_ENV === 'production';
        const resolvedName = cookieName(name);
        const domain = resolvedName.startsWith('__Host-')
            ? undefined
            : cookieDomain();
        return {
            httpOnly,
            secure: isProd,
            sameSite: 'lax',
            path,
            ...(domain ? { domain } : {}),
            ...(maxAge !== undefined ? { maxAge } : {}),
        };
    }

    setAuthCookies(
        response: Response,
        accessToken: string,
        refreshToken: string,
        csrfToken: string,
    ): void {
        response.cookie(
            cookieName(ACCESS_COOKIE),
            accessToken,
            this.buildCookieOptions(
                ACCESS_COOKIE,
                '/',
                true,
                ACCESS_TOKEN_TTL_MS,
            ),
        );
        response.cookie(
            cookieName(REFRESH_COOKIE),
            refreshToken,
            this.buildCookieOptions(
                REFRESH_COOKIE,
                '/auth/refresh',
                true,
                REFRESH_TOKEN_TTL_MS,
            ),
        );
        response.cookie(
            cookieName(CSRF_COOKIE),
            csrfToken,
            this.buildCookieOptions(
                CSRF_COOKIE,
                '/',
                false,
                REFRESH_TOKEN_TTL_MS,
            ),
        );
    }

    clearAuthCookies(response: Response): void {
        response.clearCookie(
            cookieName(ACCESS_COOKIE),
            this.buildCookieOptions(ACCESS_COOKIE, '/', true),
        );
        response.clearCookie(
            cookieName(REFRESH_COOKIE),
            this.buildCookieOptions(REFRESH_COOKIE, '/auth/refresh', true),
        );
        response.clearCookie(
            cookieName(CSRF_COOKIE),
            this.buildCookieOptions(CSRF_COOKIE, '/', false),
        );
    }
    async checktoken(id:string): Promise<Result<varification>> {
        const result = new Result<varification>();
        const getuser = await this.varRepo.findOne({where:{uid:id}});
        if(getuser == null){
            result.Success = false;
            result.Message = "No user Found token Is not valid";
            return result;
        }
        result.Data = getuser;
        result.Message = "found";
        return result;
    }

    async forgetpassword(email:string): Promise<Result<varification>> {
        const result = new Result<varification>();
        email = email.toLowerCase();
        const check = await this.userService.FIndbyemail(email);
        if(check.Data == null){
            result.Success = false;
            result.Message = "No user Found with this email";
            return result;
        }
        if(check.Success == false){
            result.Success = false;
            result.Message = check.Message;
            return result;
        }
        const existingRequest = await this.verificationRequestService.checkexisting(check.Data.id, VerificationType.PASSWORD_RESET);
        if(existingRequest.Success && existingRequest.Data != null && existingRequest.Data.expiresAt && existingRequest.Data.expiresAt > new Date()){
            result.Success = false;
            result.Message = `A password reset request is already pending for this email. wait for some time (1 hour maximum) and request again.`;
            return result;
        }
        const create = await this.verificationRequestService.createvarification({
            userId: check.Data.id,
            type: VerificationType.PASSWORD_RESET,
            targetValue: email,
            currentemail: email,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        });
        if(create.Success){
            result.Data = {
                email: email,
                uid: create.Data?.token || '',
                sendAt: new Date(),
            };
            result.Message = "Password reset request created. Please check your email.";
            return result;
        }
        return result;
    }

    async test (){
        throw new BadRequestException("chi chi bad ")
    }
    }

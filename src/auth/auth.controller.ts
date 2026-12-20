import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { loginPartialDto } from './DTO/PartialLogin.dto';
import { RegistrationDto } from './DTO/Registration.Dto';
import { loginDto } from './DTO/Login.Dto';
import { Result } from 'src/SharedServices/Result';
import { jwtGuard } from './jwtGuard.guard';
import { RolesGuard } from './Role/Roles.Guard';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from './Role/Roles.decorator';
import { varification } from './Entity/verification.entity';
import { CsrfGuard } from './csrf.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('Verifyemail')
  async verify(@Body() data: loginPartialDto): Promise<Result<loginPartialDto>> {
    return await this.authService.mailverification(data);
  }

  @Post('test')
  async a(): Promise<unknown> {
    return await this.authService.test();
  }

  @Post('register/:uid')
  async registeruser(
    @Param('uid') uid: string,
    @Body() registration: RegistrationDto,
  ): Promise<Result<RegistrationDto>> {
    const register = await this.authService.register(uid, registration);
    if (register.Data?.password) {
      register.Data.password = '#####';
    }
    return register;
  }

  @Get('checkUsertoken/:id')
  async checktoken(@Param('id') id: string): Promise<Result<varification>> {
    return await this.authService.checktoken(id);
  }

  @Get('forgetpassword/:email')
  async forgetpassword(
    @Param('email') email: string,
  ): Promise<Result<varification>> {
    return await this.authService.forgetpassword(email);
  }

  @Post('login')
  async login(
    @Body() data: loginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(data, request);
    if (result && 'accessToken' in result && result.accessToken) {
      this.authService.setAuthCookies(
        response,
        result.accessToken,
        result.refreshToken,
        result.csrfToken,
      );
      return result.response;
    }
    return result;
  }

  @Post('refresh')
  @UseGuards(CsrfGuard)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.refresh(request);
    this.authService.setAuthCookies(
      response,
      result.accessToken,
      result.refreshToken,
      result.csrfToken,
    );
    return result.response;
  }

  @Post('refresh/logout')
  @UseGuards(CsrfGuard)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logout(request);
    this.authService.clearAuthCookies(response);
    return { Success: true, Message: 'Logged out' };
  }

  @Get('me')
  @UseGuards(jwtGuard)
  me(@Req() request: Request) {
    return request.user;
  }

  @UseGuards(jwtGuard, RolesGuard)
  @ApiBearerAuth('bearerAuth')
  @Roles('owner', 'admin')
  @Get('check')
  check(@Req() data: { user: unknown }) {
    return data.user;
  }
}

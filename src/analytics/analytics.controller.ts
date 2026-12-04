import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { ApiBearerAuth } from '@nestjs/swagger';
import { jwtGuard } from 'src/auth/jwtGuard.guard';
import { RolesGuard } from 'src/auth/Role/Roles.Guard';
import { Roles } from 'src/auth/Role/Roles.decorator';
import { Result } from 'src/SharedServices/Result';
import { DateFilter } from 'src/SharedServices/pagnation';

interface AuthenticatedRequest {
  user: {
    userId: string;
  };
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Get('fullAnalyticsMonthly/:resturantId')
  fullAnalytics(
    @Param('resturantId') resturantId: string,
    @Req() req: AuthenticatedRequest,
    @Query('month') month?: number,
    @Query('year') year?: number,
  ): Promise<Result<unknown>> {
    return this.analyticsService.getFullAnalyticsMonthly(
      resturantId,
      req.user,
      year,
      month,
    );
  }

  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Get('menuanalytics/:resturantId')
  menuanalytics(
    @Param('resturantId') resturantId: string,
    @Req() req: AuthenticatedRequest,
    @Query() datefilter?: DateFilter,
  ): Promise<Result<unknown>> {
    return this.analyticsService.menuanalytics(
      resturantId,
      req.user,
      datefilter,
    );
  }
}

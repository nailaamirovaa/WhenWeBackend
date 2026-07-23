import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StatsService } from './stats.service';

@ApiTags('stats')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('groups/:id/stats')
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get()
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') groupId: string,
    @Query('period') period?: 'month' | 'all',
  ) {
    return this.statsService.getStats(groupId, user.id, period === 'all' ? 'all' : 'month');
  }

  @Get('share')
  share(@CurrentUser() user: AuthenticatedUser, @Param('id') groupId: string) {
    return this.statsService.getShareable(groupId, user.id);
  }
}

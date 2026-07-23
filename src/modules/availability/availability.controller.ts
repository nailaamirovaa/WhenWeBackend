import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AvailabilityService } from './availability.service';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';

@ApiTags('availability')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get('users/me/availability')
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.availabilityService.getMine(user.id);
  }

  @Put('users/me/availability')
  updateMine(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateAvailabilityDto) {
    return this.availabilityService.updateMine(user.id, dto);
  }

  @Get('groups/:id/overlap')
  getOverlap(@CurrentUser() user: AuthenticatedUser, @Param('id') groupId: string) {
    return this.availabilityService.getGroupOverlap(groupId, user.id);
  }
}

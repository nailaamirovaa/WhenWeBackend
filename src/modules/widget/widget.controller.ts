import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WidgetService } from './widget.service';

@ApiTags('widget')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('widget')
export class WidgetController {
  constructor(private readonly widgetService: WidgetService) {}

  @Get('next')
  getNext(@CurrentUser() user: AuthenticatedUser) {
    return this.widgetService.getNext(user.id);
  }
}

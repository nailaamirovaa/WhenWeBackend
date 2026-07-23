import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequiresPro } from '../../common/decorators/requires-pro.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { RecurringService } from './recurring.service';
import { CreateRecurringDto } from './dto/create-recurring.dto';

@ApiTags('recurring')
@ApiBearerAuth()
@Controller()
export class RecurringController {
  constructor(private readonly recurringService: RecurringService) {}

  @RequiresPro('recurring')
  @Post('groups/:id/recurring')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') groupId: string,
    @Body() dto: CreateRecurringDto,
  ) {
    return this.recurringService.create(groupId, user.id, dto);
  }

  @RequiresPro('recurring')
  @Get('recurring/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.recurringService.get(id, user.id);
  }

  @RequiresPro('recurring')
  @Patch('recurring/:id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreateRecurringDto>,
  ) {
    return this.recurringService.update(id, user.id, dto);
  }

  @RequiresPro('recurring')
  @Delete('recurring/:id')
  stop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.recurringService.stop(id, user.id);
  }
}

import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequiresEventUnlock } from '../../common/decorators/requires-event-unlock.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { PaymentsService } from './payments.service';
import { MarkPaidDto } from './dto/mark-paid.dto';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('events/:id/costs')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @RequiresEventUnlock()
  @Get()
  getSettlement(@CurrentUser() user: AuthenticatedUser, @Param('id') eventId: string) {
    return this.paymentsService.getSettlement(eventId, user.id);
  }

  @RequiresEventUnlock()
  @Patch(':membershipId')
  markPaid(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') eventId: string,
    @Param('membershipId') membershipId: string,
    @Body() dto: MarkPaidDto,
  ) {
    return this.paymentsService.markPaid(eventId, user.id, membershipId, dto);
  }
}

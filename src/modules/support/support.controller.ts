import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SupportService } from './support.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateFeatureSuggestionDto } from './dto/create-feature-suggestion.dto';

@ApiTags('support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Get('articles')
  search(@Query('query') query?: string) {
    return this.supportService.searchArticles(query);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('tickets')
  createTicket(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTicketDto) {
    return this.supportService.createTicket(user.id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('feature-suggestions')
  createFeatureSuggestion(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFeatureSuggestionDto,
  ) {
    return this.supportService.createFeatureSuggestion(user.id, dto);
  }
}

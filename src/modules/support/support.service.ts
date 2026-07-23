import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SUPPORT_ARTICLES } from './support-articles.data';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateFeatureSuggestionDto } from './dto/create-feature-suggestion.dto';

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  searchArticles(query?: string) {
    if (!query) return SUPPORT_ARTICLES;
    const q = query.toLowerCase();
    return SUPPORT_ARTICLES.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.tags.some((t) => t.includes(q)),
    );
  }

  createTicket(userId: string, dto: CreateTicketDto) {
    return this.prisma.supportTicket.create({
      data: { userId, type: dto.type, subject: dto.subject, body: dto.body },
    });
  }

  createFeatureSuggestion(userId: string, dto: CreateFeatureSuggestionDto) {
    return this.prisma.featureSuggestion.create({
      data: { userId, subject: dto.subject, body: dto.body },
    });
  }
}

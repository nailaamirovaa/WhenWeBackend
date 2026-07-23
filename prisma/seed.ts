import { PrismaClient, ActivityType } from '@prisma/client';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

function inviteCode(): string {
  return randomBytes(6).toString('base64url');
}

function shareSlug(): string {
  return randomBytes(8).toString('base64url');
}

async function main() {
  const organizer = await prisma.user.upsert({
    where: { phoneE164: '+15550001111' },
    update: {},
    create: {
      phoneE164: '+15550001111',
      fullName: 'Alex Organizer',
      locale: 'en',
      timeZone: 'America/New_York',
      isPro: false,
    },
  });

  const friend = await prisma.user.upsert({
    where: { phoneE164: '+15550002222' },
    update: {},
    create: {
      phoneE164: '+15550002222',
      fullName: 'Sam Friend',
      locale: 'en',
      timeZone: 'America/New_York',
    },
  });

  const group = await prisma.group.create({
    data: {
      name: 'Sunday Football',
      activityType: ActivityType.football,
      emoji: '⚽️',
      ownerId: organizer.id,
      defaultTimeZone: 'America/New_York',
      inviteCode: inviteCode(),
      memberships: {
        create: [
          {
            userId: organizer.id,
            displayName: organizer.fullName!,
            role: 'organizer',
            joinedVia: 'app',
          },
          {
            userId: friend.id,
            displayName: friend.fullName!,
            role: 'member',
            joinedVia: 'link',
          },
          {
            displayName: 'Jordan (tokenless)',
            role: 'member',
            joinedVia: 'link',
          },
        ],
      },
    },
    include: { memberships: true },
  });

  const startsAt = new Date();
  startsAt.setDate(startsAt.getDate() + 3);
  startsAt.setHours(19, 0, 0, 0);

  await prisma.event.create({
    data: {
      groupId: group.id,
      title: null,
      activityType: ActivityType.football,
      startsAt,
      timeZone: group.defaultTimeZone,
      durationMin: 90,
      locationName: 'Riverside Pitch',
      capacity: 12,
      minPlayers: 8,
      costPerPerson: 500,
      currency: 'USD',
      waitlistEnabled: true,
      status: 'open',
      createdBy: organizer.id,
      shareSlug: shareSlug(),
      rsvps: {
        create: [
          {
            membershipId: group.memberships.find((m) => m.userId === organizer.id)!.id,
            response: 'going',
            source: 'app',
          },
        ],
      },
    },
  });

  await prisma.notificationPreference.upsert({
    where: { userId: organizer.id },
    update: {},
    create: { userId: organizer.id },
  });
  await prisma.notificationPreference.upsert({
    where: { userId: friend.id },
    update: {},
    create: { userId: friend.id },
  });

  console.log('Seed complete:', { organizer: organizer.phoneE164, group: group.name });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

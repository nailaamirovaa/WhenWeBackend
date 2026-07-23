// Placeholder static metadata — swap for a real CMS-backed source when available.
export interface SupportArticle {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  url: string;
}

export const SUPPORT_ARTICLES: SupportArticle[] = [
  {
    id: 'getting-started',
    title: 'Getting started with WhenWe',
    summary: 'Create your first group and post an event in under a minute.',
    tags: ['onboarding', 'groups', 'events'],
    url: 'https://help.whenwe.app/getting-started',
  },
  {
    id: 'recurring-games',
    title: 'Setting up a recurring weekly game',
    summary: 'Automate the weekly ask and reminders for a standing game night.',
    tags: ['recurring', 'pro'],
    url: 'https://help.whenwe.app/recurring-games',
  },
  {
    id: 'waitlist-explained',
    title: 'How the waitlist and capacity work',
    summary: 'What happens when a game fills up, and how auto-promotion works.',
    tags: ['waitlist', 'capacity'],
    url: 'https://help.whenwe.app/waitlist',
  },
  {
    id: 'payments-tracking',
    title: 'Tracking who paid',
    summary: 'WhenWe tracks who owes what — it never moves real money.',
    tags: ['payments', 'pro'],
    url: 'https://help.whenwe.app/payments',
  },
  {
    id: 'notifications-quiet-hours',
    title: 'Notification preferences & quiet hours',
    summary: 'Choose which pushes you get and when they should wait until morning.',
    tags: ['notifications', 'quiet hours'],
    url: 'https://help.whenwe.app/notifications',
  },
];

export const queryKeys = {
  me: ['auth', 'me'] as const,
  catalog: ['catalog'] as const,
  board: (from: string, days: number) => ['frontdesk', 'board', from, days] as const,
} as const;

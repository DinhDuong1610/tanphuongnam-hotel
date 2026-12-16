import { OneHotelSyncRun } from '@tpn/contracts';
import { toHotelDayjs } from '@tpn/ui';

function ohUuid(group: number, index: number): string {
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = index.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

export function buildSeedOneHotelSyncData(todayIso: string): {
  runs: OneHotelSyncRun[];
  activeImportedIds: Set<string>;
} {
  const twoHoursAgo =
    toHotelDayjs(new Date(Date.now() - 2 * 60 * 60_000).toISOString())?.format(
      'YYYY-MM-DDTHH:mm:ss+07:00',
    ) ?? `${todayIso}T08:00:00+07:00`;
  const twoHoursAgoEnd =
    toHotelDayjs(new Date(Date.now() - 118 * 60_000).toISOString())?.format(
      'YYYY-MM-DDTHH:mm:ss+07:00',
    ) ?? `${todayIso}T08:02:00+07:00`;

  const runs: OneHotelSyncRun[] = [
    OneHotelSyncRun.parse({
      id: ohUuid(0x0921, 1),
      trigger: 'AUTO',
      status: 'SUCCESS',
      syncFrom: todayIso,
      startedAt: twoHoursAgo,
      finishedAt: twoHoursAgoEnd,
      startedByName: 'Minh',
      received: 2,
      created: 2,
      updated: 0,
      cancelled: 0,
      skipped: 0,
      error: null,
    }),
  ];

  return {
    runs,
    activeImportedIds: new Set(['oh-seed-1', 'oh-seed-2']),
  };
}

import type { HousekeepingStatus } from '@tpn/contracts';
import type { HousekeepingRoomData } from '@/lib/api';

export type HousekeepingOccupancy = HousekeepingRoomData['occupancy'];

export const HK_STATUS_ORDER: readonly HousekeepingStatus[] = [
  'CLEAN',
  'DIRTY',
  'CLEANING',
  'OUT_OF_ORDER',
  'REPAIR',
  'LOCKED',
] as const;

export const OCCUPANCY_ORDER: readonly HousekeepingOccupancy[] = [
  'VACANT',
  'IN_HOUSE',
  'ARRIVAL',
  'DEPARTURE',
] as const;

export const BLOCKING_HK_STATUSES = new Set<HousekeepingStatus>([
  'OUT_OF_ORDER',
  'REPAIR',
  'LOCKED',
]);

export const CLEANABLE_HK_STATUSES = new Set<HousekeepingStatus>(['DIRTY', 'CLEANING']);

export function isBlockingHkStatus(status: HousekeepingStatus): boolean {
  return BLOCKING_HK_STATUSES.has(status);
}

export function isCleanableHkStatus(status: HousekeepingStatus): boolean {
  return CLEANABLE_HK_STATUSES.has(status);
}

export const OCCUPANCY_BADGE_CLASSES: Record<HousekeepingOccupancy, string> = {
  VACANT:
    'border-[var(--color-border)] bg-[var(--color-surface-subtle)] text-[var(--color-text-secondary)]',
  IN_HOUSE:
    'border-[var(--status-in-house-border)] bg-[var(--status-in-house-bg)] text-[var(--status-in-house-fg)]',
  ARRIVAL:
    'border-[var(--status-exp-arrival-border)] bg-[var(--status-exp-arrival-bg)] text-[var(--status-exp-arrival-fg)]',
  DEPARTURE:
    'border-[var(--status-exp-departure-border)] bg-[var(--status-exp-departure-bg)] text-[var(--status-exp-departure-fg)]',
};

export const HK_CARD_ACCENT_CLASSES: Record<HousekeepingStatus, string> = {
  CLEAN: 'border-l-4 border-l-[var(--hk-clean-border)]',
  DIRTY: 'border-l-4 border-l-[var(--hk-dirty-border)]',
  CLEANING: 'border-l-4 border-l-[var(--hk-cleaning-border)]',
  OUT_OF_ORDER: 'border-l-4 border-l-[var(--hk-out-of-order-border)]',
  REPAIR: 'border-l-4 border-l-[var(--hk-repair-border)]',
  LOCKED: 'border-l-4 border-l-[var(--hk-locked-border)]',
};

export interface HousekeepingFloorGroup {
  floor: number;
  rooms: HousekeepingRoomData[];
  totalCount: number;
  cleanCount: number;
  cleanableRooms: HousekeepingRoomData[];
  lockedRooms: HousekeepingRoomData[];
}

export function sortHousekeepingFloors(floors: readonly number[]): number[] {
  return [...floors].sort((a, b) => {
    if (a === 0 && b !== 0) return 1;
    if (b === 0 && a !== 0) return -1;
    return a - b;
  });
}

export function groupRoomsByFloor(
  rooms: readonly HousekeepingRoomData[],
): HousekeepingFloorGroup[] {
  const byFloor = new Map<number, HousekeepingRoomData[]>();
  for (const room of rooms) {
    const list = byFloor.get(room.floor) ?? [];
    list.push(room);
    byFloor.set(room.floor, list);
  }

  return sortHousekeepingFloors(Array.from(byFloor.keys())).map((floor) => {
    const floorRooms = [...(byFloor.get(floor) ?? [])].sort((a, b) =>
      a.number.localeCompare(b.number, 'en'),
    );
    return {
      floor,
      rooms: floorRooms,
      totalCount: floorRooms.length,
      cleanCount: floorRooms.filter((r) => r.hkStatus === 'CLEAN').length,
      cleanableRooms: floorRooms.filter((r) => isCleanableHkStatus(r.hkStatus)),
      lockedRooms: floorRooms.filter((r) => isBlockingHkStatus(r.hkStatus)),
    };
  });
}

export function countRoomsByHkStatus(rooms: readonly HousekeepingRoomData[]): {
  total: number;
  byStatus: Record<HousekeepingStatus, number>;
} {
  const byStatus: Record<HousekeepingStatus, number> = {
    CLEAN: 0,
    DIRTY: 0,
    CLEANING: 0,
    OUT_OF_ORDER: 0,
    REPAIR: 0,
    LOCKED: 0,
  };
  for (const room of rooms) {
    byStatus[room.hkStatus] += 1;
  }
  return { total: rooms.length, byStatus };
}

export function countRoomsByOccupancy(
  rooms: readonly HousekeepingRoomData[],
): Record<HousekeepingOccupancy, number> {
  const counts: Record<HousekeepingOccupancy, number> = {
    VACANT: 0,
    IN_HOUSE: 0,
    ARRIVAL: 0,
    DEPARTURE: 0,
  };
  for (const room of rooms) {
    counts[room.occupancy] += 1;
  }
  return counts;
}

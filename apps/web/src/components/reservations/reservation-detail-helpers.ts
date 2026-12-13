import type { Reservation, ReservationRoomStatus } from '@tpn/contracts';

export interface MissingGuestFieldItem {
  pathKey: string;
  fieldKey: string;
  message: string;
}

export interface ParsedStayMissingDetails {
  reservationRoomId: string | null;
  fields: MissingGuestFieldItem[];
}

export function getRoomStatusBadgeVariant(
  status: ReservationRoomStatus,
): 'default' | 'brand' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'TENTATIVE':
      return 'warning';
    case 'CONFIRMED':
      return 'info';
    case 'IN_HOUSE':
      return 'success';
    case 'CHECKED_OUT':
      return 'default';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'danger';
  }
}

export function parseStayMissingDetails(details: unknown): ParsedStayMissingDetails | null {
  if (!details || typeof details !== 'object') {
    return null;
  }
  const record = details as Record<string, unknown>;
  const rawFields = record.fields;
  if (!Array.isArray(rawFields) || rawFields.length === 0) {
    return null;
  }

  const fields: MissingGuestFieldItem[] = [];
  for (const item of rawFields) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const pathArr = Array.isArray(entry.path) ? entry.path : [];
    const pathKey = pathArr.map(String).join('.');
    const lastSegment = pathArr.length > 0 ? String(pathArr[pathArr.length - 1]) : 'guests';
    const message =
      typeof entry.message === 'string' && entry.message.trim().length > 0
        ? entry.message
        : 'Trường bắt buộc.';
    if (pathKey) {
      fields.push({ pathKey, fieldKey: lastSegment, message });
    }
  }

  if (fields.length === 0) {
    return null;
  }

  return {
    reservationRoomId:
      typeof record.reservationRoomId === 'string' ? record.reservationRoomId : null,
    fields,
  };
}

export function computeReservationTotals(reservation: Reservation): {
  totalVnd: number;
  depositVnd: number;
  paidVnd: number;
  remainingVnd: number;
  assignedCount: number;
  activeCount: number;
} {
  let total = BigInt(0);
  let deposit = BigInt(0);
  let paid = BigInt(0);
  let remaining = BigInt(0);
  let assignedCount = 0;
  let activeCount = 0;

  for (const room of reservation.rooms) {
    if (room.status !== 'CANCELLED') {
      activeCount += 1;
      total += BigInt(room.totalVnd);
      deposit += BigInt(room.depositVnd);
      paid += BigInt(room.paidVnd);
      remaining += BigInt(room.remainingVnd);
      if (room.roomId) {
        assignedCount += 1;
      }
    }
  }

  return {
    totalVnd: Number(total),
    depositVnd: Number(deposit),
    paidVnd: Number(paid),
    remainingVnd: Number(remaining),
    assignedCount,
    activeCount,
  };
}

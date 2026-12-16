import {
  BoardQuery,
  type BoardStatus,
  type ReservationRoomStatus,
} from "@tpn/contracts";
import { serializeHotelDate } from "../common/serialize";

const DAY = 86_400_000;
export function hotelWindow(from: string, days: number) {
  const start = new Date(`${from}T00:00:00+07:00`);
  return { start, end: new Date(start.getTime() + days * DAY) };
}

// IsoDate checks shape only; reject impossible dates and unknown query fields here.
export const boardQuery = BoardQuery.strict().refine(
  ({ from, days }) => {
    const { start, end } = hotelWindow(from, days);
    return (
      Number.isFinite(start.getTime()) &&
      Number.isFinite(end.getTime()) &&
      serializeHotelDate(start) === from &&
      serializeHotelDate(end).length === 10
    );
  },
  { path: ["from"], message: "Invalid hotel calendar date" },
);

export function overlaps(
  arrivalAt: Date,
  departureAt: Date,
  window: ReturnType<typeof hotelWindow>,
) {
  return arrivalAt < window.end && departureAt > window.start;
}

/** Unclosed checked-in segments remain in-house through the request timestamp. */
export function effectiveDeparture(
  room: {
    departureAt: Date;
    checkedInAt: Date | null;
    checkedOutAt: Date | null;
  },
  now: Date,
) {
  return (
    room.checkedOutAt ??
    (room.checkedInAt && room.departureAt < now ? now : room.departureAt)
  );
}

export interface StatusInput {
  legacyCode?: string | null;
  status: ReservationRoomStatus;
  arrivalAt: Date;
  departureAt: Date;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  isFoc: boolean;
  confirmed: boolean;
  hasDeposit: boolean;
}

export function deriveBoardStatus(
  input: StatusInput,
  today: string,
): BoardStatus {
  if (input.status === "NO_SHOW") return "NO_SHOW";
  if (input.status === "CHECKED_OUT") {
    if (input.legacyCode?.startsWith("KBTT:")) return "CHECKED_OUT";
    const noon = new Date(
      `${serializeHotelDate(input.departureAt)}T12:00:00+07:00`,
    );
    return input.checkedOutAt && input.checkedOutAt > noon
      ? "LATE_CHECKED_OUT"
      : "CHECKED_OUT";
  }
  if (input.status === "IN_HOUSE")
    return serializeHotelDate(input.departureAt) === today
      ? "EXP_DEPARTURE"
      : "IN_HOUSE";
  if (input.isFoc) return "FOC";
  if (!input.checkedInAt && serializeHotelDate(input.arrivalAt) === today)
    return "EXP_ARRIVAL";
  if (input.confirmed && input.hasDeposit) return "DEPOSITED";
  return input.confirmed ? "CONFIRMED" : "TENTATIVE";
}

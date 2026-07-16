import { desc, eq } from "drizzle-orm";
import { db, threadsTable, bookingsTable, doctorsTable, type ThreadRow } from "@workspace/db";
import { buildTranscriptSummary } from "./summary";

export async function loadActiveBooking(threadId: string) {
  const rows = await db
    .select({
      id: bookingsTable.id,
      threadId: bookingsTable.threadId,
      doctorId: bookingsTable.doctorId,
      doctorName: doctorsTable.name,
      date: bookingsTable.date,
      time: bookingsTable.time,
      patientEmail: bookingsTable.patientEmail,
      status: bookingsTable.status,
      confirmationStatus: bookingsTable.confirmationStatus,
      createdAt: bookingsTable.createdAt,
    })
    .from(bookingsTable)
    .innerJoin(doctorsTable, eq(bookingsTable.doctorId, doctorsTable.id))
    .where(eq(bookingsTable.threadId, threadId))
    .orderBy(desc(bookingsTable.createdAt))
    .limit(1);

  const booking = rows[0];
  if (!booking || booking.status === "cancelled") return null;

  return {
    id: booking.id,
    threadId: booking.threadId,
    doctorId: booking.doctorId,
    doctorName: booking.doctorName,
    date: booking.date,
    time: booking.time,
    patientEmail: booking.patientEmail,
    status: booking.status as "confirmed" | "cancelled",
    confirmationStatus: booking.confirmationStatus as
      | "pending"
      | "confirmed"
      | "needs_reschedule",
  };
}

export async function buildThreadStateResponse(row: ThreadRow) {
  const activeBooking = await loadActiveBooking(row.id);

  return {
    id: row.id,
    disclosureShown: row.disclosureShown,
    escalationRequested: row.escalationRequested,
    safety: row.safety,
    bookingDetails: row.bookingDetails,
    transcriptSummary: buildTranscriptSummary(row.bookingDetails),
    messages: row.messages,
    toolLog: row.toolLog,
    activeBooking,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

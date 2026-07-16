import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, bookingsTable, slotsTable, doctorsTable, waitlistTable } from "@workspace/db";
import { ConfirmBookingParams, ConfirmBookingBody, ConfirmBookingResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.post("/bookings/:id/confirm", async (req, res): Promise<void> => {
  const params = ConfirmBookingParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = ConfirmBookingBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const [booking] = await db
    .select()
    .from(bookingsTable)
    .where(eq(bookingsTable.id, params.data.id));

  if (!booking) {
    res.status(404).json({ error: "Booking not found" });
    return;
  }

  if (body.data.confirmed) {
    const [updated] = await db
      .update(bookingsTable)
      .set({ confirmationStatus: "confirmed" })
      .where(eq(bookingsTable.id, booking.id))
      .returning();

    const [doctor] = await db
      .select()
      .from(doctorsTable)
      .where(eq(doctorsTable.id, updated!.doctorId));

    res.json(
      ConfirmBookingResponse.parse({ ...updated, doctorName: doctor?.name ?? "Unknown" }),
    );
    return;
  }

  // Patient can't make it: release the slot, mark the booking cancelled, and
  // reoffer the freed slot to the next matching waitlist entry, if any.
  const [updated] = await db
    .update(bookingsTable)
    .set({ status: "cancelled", confirmationStatus: "needs_reschedule" })
    .where(eq(bookingsTable.id, booking.id))
    .returning();

  await db
    .update(slotsTable)
    .set({ status: "open" })
    .where(eq(slotsTable.id, booking.slotId));

  const [waitlistEntry] = await db
    .select()
    .from(waitlistTable)
    .where(
      and(
        eq(waitlistTable.doctorId, booking.doctorId),
        eq(waitlistTable.date, booking.date),
        eq(waitlistTable.fulfilled, false),
      ),
    )
    .orderBy(waitlistTable.createdAt)
    .limit(1);

  if (waitlistEntry) {
    await db
      .update(waitlistTable)
      .set({ fulfilled: true })
      .where(eq(waitlistTable.id, waitlistEntry.id));

    await db
      .update(slotsTable)
      .set({ status: "booked" })
      .where(eq(slotsTable.id, booking.slotId));

    await db.insert(bookingsTable).values({
      threadId: waitlistEntry.threadId,
      doctorId: booking.doctorId,
      slotId: booking.slotId,
      date: booking.date,
      time: booking.time,
      patientEmail: waitlistEntry.patientEmail,
      status: "confirmed",
      confirmationStatus: "pending",
    });
  }

  const [doctor] = await db
    .select()
    .from(doctorsTable)
    .where(eq(doctorsTable.id, updated!.doctorId));

  res.json(
    ConfirmBookingResponse.parse({ ...updated, doctorName: doctor?.name ?? "Unknown" }),
  );
});

export default router;

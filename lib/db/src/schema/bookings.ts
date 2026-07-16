import { pgTable, serial, integer, date, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { doctorsTable } from "./doctors";
import { slotsTable } from "./slots";

// status: "confirmed" | "cancelled"
// confirmationStatus: "pending" | "confirmed" | "needs_reschedule"
export const bookingsTable = pgTable("bookings", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id").notNull(),
  doctorId: integer("doctor_id")
    .notNull()
    .references(() => doctorsTable.id),
  slotId: integer("slot_id")
    .notNull()
    .references(() => slotsTable.id),
  date: date("date", { mode: "string" }).notNull(),
  time: text("time").notNull(),
  patientEmail: text("patient_email").notNull(),
  status: text("status").notNull().default("confirmed"),
  confirmationStatus: text("confirmation_status")
    .notNull()
    .default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertBookingSchema = createInsertSchema(bookingsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertBooking = z.infer<typeof insertBookingSchema>;
export type BookingRow = typeof bookingsTable.$inferSelect;

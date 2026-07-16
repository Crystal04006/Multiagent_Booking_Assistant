import { pgTable, serial, integer, date, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { doctorsTable } from "./doctors";

export const waitlistTable = pgTable("waitlist", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id").notNull(),
  doctorId: integer("doctor_id")
    .notNull()
    .references(() => doctorsTable.id),
  date: date("date", { mode: "string" }).notNull(),
  patientEmail: text("patient_email").notNull(),
  fulfilled: boolean("fulfilled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertWaitlistSchema = createInsertSchema(waitlistTable).omit({
  id: true,
  createdAt: true,
});
export type InsertWaitlistEntry = z.infer<typeof insertWaitlistSchema>;
export type WaitlistEntry = typeof waitlistTable.$inferSelect;

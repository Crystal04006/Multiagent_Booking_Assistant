import { pgTable, serial, integer, date, text, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { doctorsTable } from "./doctors";

// status: "open" | "booked"
export const slotsTable = pgTable(
  "slots",
  {
    id: serial("id").primaryKey(),
    doctorId: integer("doctor_id")
      .notNull()
      .references(() => doctorsTable.id),
    date: date("date", { mode: "string" }).notNull(),
    time: text("time").notNull(),
    status: text("status").notNull().default("open"),
  },
  (table) => [unique().on(table.doctorId, table.date, table.time)],
);

export const insertSlotSchema = createInsertSchema(slotsTable).omit({
  id: true,
});
export type InsertSlot = z.infer<typeof insertSlotSchema>;
export type Slot = typeof slotsTable.$inferSelect;

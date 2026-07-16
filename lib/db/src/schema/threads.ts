import { pgTable, text, boolean, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export type BookingFieldConfidence = "verified" | "inferred" | "unconfirmed";

export interface BookingFieldJson {
  value: string | null;
  confidence: BookingFieldConfidence;
  reasonAsked: string | null;
}

export interface BookingDetailsJson {
  reason: BookingFieldJson;
  specialty: BookingFieldJson;
  doctor: BookingFieldJson;
  date: BookingFieldJson;
  time: BookingFieldJson;
  email: BookingFieldJson;
  insurancePlan: BookingFieldJson;
  insuranceVerified: boolean;
}

export interface SafetyStateJson {
  redFlagDetected: boolean;
  redFlagReason: string | null;
  escalationRequested: boolean;
  failedClarificationCount: number;
}

export interface ChatMessageJson {
  id: string;
  role: "ai" | "user";
  text: string;
  eyebrow: string | null;
  safety: boolean;
  liveStatus: boolean;
  createdAt: string;
}

export const threadsTable = pgTable("threads", {
  id: text("id").primaryKey(),
  disclosureShown: boolean("disclosure_shown").notNull().default(false),
  escalationRequested: boolean("escalation_requested")
    .notNull()
    .default(false),
  safety: jsonb("safety").notNull().$type<SafetyStateJson>(),
  bookingDetails: jsonb("booking_details")
    .notNull()
    .$type<BookingDetailsJson>(),
  messages: jsonb("messages").notNull().$type<ChatMessageJson[]>(),
  toolLog: jsonb("tool_log").notNull().$type<string[]>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertThreadSchema = createInsertSchema(threadsTable).omit({
  createdAt: true,
  updatedAt: true,
});
export type InsertThread = z.infer<typeof insertThreadSchema>;
export type ThreadRow = typeof threadsTable.$inferSelect;

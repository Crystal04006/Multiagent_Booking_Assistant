import type OpenAI from "openai";
import { and, eq, gte, ne } from "drizzle-orm";
import {
  db,
  doctorsTable,
  slotsTable,
  bookingsTable,
  waitlistTable,
  type BookingDetailsJson,
  type BookingFieldConfidence,
} from "@workspace/db";

export const toolDefinitions: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_availability",
      description:
        "Look up open appointment slots, optionally filtered by specialty, doctor name, or date. Always call this before telling a patient what's available.",
      parameters: {
        type: "object",
        properties: {
          specialty: {
            type: "string",
            description:
              "e.g. 'Family Medicine', 'Pediatrics', 'Internal Medicine'. Omit to search all specialties.",
          },
          doctorName: {
            type: "string",
            description: "Filter to a specific doctor by name. Omit to search all doctors.",
          },
          date: {
            type: "string",
            description: "YYYY-MM-DD. Omit to search the next 14 days.",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "reserve_slot",
      description:
        "Atomically reserve a specific open slot for the patient. Only call this after the patient has explicitly confirmed the doctor, date, and time, and you have their email address.",
      parameters: {
        type: "object",
        properties: {
          doctorName: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
          time: { type: "string", description: "e.g. '2:00 PM'" },
          patientEmail: { type: "string" },
        },
        required: ["doctorName", "date", "time", "patientEmail"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "modify_booking",
      description:
        "Move an existing booking to a new date/time. Only works if the new slot is open.",
      parameters: {
        type: "object",
        properties: {
          bookingId: { type: "integer" },
          newDate: { type: "string", description: "YYYY-MM-DD" },
          newTime: { type: "string" },
        },
        required: ["bookingId", "newDate", "newTime"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_booking",
      description:
        "Cancel an existing booking and release the slot. Automatically reoffers the freed slot to the next matching waitlist entry, if any.",
      parameters: {
        type: "object",
        properties: {
          bookingId: { type: "integer" },
        },
        required: ["bookingId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "insurance_lookup",
      description:
        "Check whether a given insurance plan is accepted by a specific doctor. Always call this before telling a patient their insurance is or isn't accepted.",
      parameters: {
        type: "object",
        properties: {
          doctorName: { type: "string" },
          insurancePlan: { type: "string" },
        },
        required: ["doctorName", "insurancePlan"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_booking_field",
      description:
        "Persist a single booking field (reason, specialty, doctor, date, time, email, or insurancePlan) with a confidence level and a short explanation of why it's needed. Call this every time you learn or infer a field.",
      parameters: {
        type: "object",
        properties: {
          field: {
            type: "string",
            enum: [
              "reason",
              "specialty",
              "doctor",
              "date",
              "time",
              "email",
              "insurancePlan",
            ],
          },
          value: { type: "string" },
          confidence: {
            type: "string",
            enum: ["verified", "inferred", "unconfirmed"],
          },
          reasonAsked: {
            type: "string",
            description: "Short, patient-facing reason this field is needed.",
          },
        },
        required: ["field", "value", "confidence", "reasonAsked"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_escalation",
      description:
        "Flag this conversation for a human front-desk staff member to take over, because the patient asked for a person or you're stuck.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string" },
        },
        required: ["reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "join_waitlist",
      description:
        "Add the patient to the waitlist for a doctor on a specific date when no slots are currently open.",
      parameters: {
        type: "object",
        properties: {
          doctorName: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
          patientEmail: { type: "string" },
        },
        required: ["doctorName", "date", "patientEmail"],
        additionalProperties: false,
      },
    },
  },
];

interface ToolContext {
  threadId: string;
  bookingDetails: BookingDetailsJson;
  toolLog: string[];
}

async function findDoctorByName(name: string) {
  const doctors = await db.select().from(doctorsTable);
  const lower = name.trim().toLowerCase();
  return (
    doctors.find((d) => d.name.toLowerCase().includes(lower)) ??
    doctors.find((d) => lower.includes(d.name.toLowerCase().split(" ").pop() ?? "")) ??
    null
  );
}

async function checkAvailability(
  args: { specialty?: string; doctorName?: string; date?: string },
  ctx: ToolContext,
) {
  const conditions = [eq(slotsTable.status, "open")];

  let doctorIds: number[] | null = null;
  if (args.doctorName) {
    const doctor = await findDoctorByName(args.doctorName);
    if (!doctor) {
      ctx.toolLog.push(`check_availability: no doctor matching "${args.doctorName}"`);
      return { slots: [], note: `No doctor found matching "${args.doctorName}".` };
    }
    doctorIds = [doctor.id];
  } else if (args.specialty) {
    const doctors = await db
      .select()
      .from(doctorsTable)
      .where(eq(doctorsTable.specialty, args.specialty));
    doctorIds = doctors.map((d) => d.id);
    if (doctorIds.length === 0) {
      ctx.toolLog.push(`check_availability: no doctors for specialty "${args.specialty}"`);
      return { slots: [], note: `No doctors found for specialty "${args.specialty}".` };
    }
  }

  if (args.date) {
    conditions.push(eq(slotsTable.date, args.date));
  } else {
    const today = new Date().toISOString().slice(0, 10);
    conditions.push(gte(slotsTable.date, today));
  }

  const rows = await db
    .select({
      id: slotsTable.id,
      date: slotsTable.date,
      time: slotsTable.time,
      doctorId: slotsTable.doctorId,
    })
    .from(slotsTable)
    .where(and(...conditions))
    .limit(200);

  const doctors = await db.select().from(doctorsTable);
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));

  const filtered = doctorIds
    ? rows.filter((r) => doctorIds!.includes(r.doctorId))
    : rows;

  const slots = filtered
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 10)
    .map((r) => ({
      doctorName: doctorMap.get(r.doctorId)?.name ?? "Unknown",
      specialty: doctorMap.get(r.doctorId)?.specialty ?? "Unknown",
      date: r.date,
      time: r.time,
    }));

  ctx.toolLog.push(
    `check_availability(${JSON.stringify(args)}) -> ${slots.length} open slot(s) found`,
  );

  return { slots };
}

async function reserveSlot(
  args: { doctorName: string; date: string; time: string; patientEmail: string },
  ctx: ToolContext,
) {
  const doctor = await findDoctorByName(args.doctorName);
  if (!doctor) {
    ctx.toolLog.push(`reserve_slot: no doctor matching "${args.doctorName}"`);
    return { success: false, reason: `No doctor found matching "${args.doctorName}".` };
  }

  // Atomic reservation: a single UPDATE ... WHERE status = 'open' can only
  // succeed for one caller even under concurrent requests, since Postgres
  // serializes the row-level update.
  const updated = await db
    .update(slotsTable)
    .set({ status: "booked" })
    .where(
      and(
        eq(slotsTable.doctorId, doctor.id),
        eq(slotsTable.date, args.date),
        eq(slotsTable.time, args.time),
        eq(slotsTable.status, "open"),
      ),
    )
    .returning();

  if (updated.length === 0) {
    ctx.toolLog.push(
      `reserve_slot(${doctor.name}, ${args.date} ${args.time}) -> slot unavailable`,
    );
    return {
      success: false,
      reason: "That slot is no longer available. Please offer check_availability results instead.",
    };
  }

  const slot = updated[0]!;
  const [booking] = await db
    .insert(bookingsTable)
    .values({
      threadId: ctx.threadId,
      doctorId: doctor.id,
      slotId: slot.id,
      date: args.date,
      time: args.time,
      patientEmail: args.patientEmail,
      status: "confirmed",
      confirmationStatus: "pending",
    })
    .returning();

  ctx.toolLog.push(
    `reserve_slot(${doctor.name}, ${args.date} ${args.time}) -> booking #${booking!.id} confirmed`,
  );

  return {
    success: true,
    booking: {
      id: booking!.id,
      doctorName: doctor.name,
      date: args.date,
      time: args.time,
    },
  };
}

async function modifyBooking(
  args: { bookingId: number; newDate: string; newTime: string },
  ctx: ToolContext,
) {
  const [booking] = await db
    .select()
    .from(bookingsTable)
    .where(eq(bookingsTable.id, args.bookingId));

  if (!booking || booking.status === "cancelled") {
    ctx.toolLog.push(`modify_booking(#${args.bookingId}) -> booking not found`);
    return { success: false, reason: "Booking not found." };
  }

  const reserved = await db
    .update(slotsTable)
    .set({ status: "booked" })
    .where(
      and(
        eq(slotsTable.doctorId, booking.doctorId),
        eq(slotsTable.date, args.newDate),
        eq(slotsTable.time, args.newTime),
        eq(slotsTable.status, "open"),
      ),
    )
    .returning();

  if (reserved.length === 0) {
    ctx.toolLog.push(
      `modify_booking(#${args.bookingId}) -> new slot ${args.newDate} ${args.newTime} unavailable`,
    );
    return { success: false, reason: "That new slot is not available." };
  }

  // Release the old slot now that the new one is secured.
  await db
    .update(slotsTable)
    .set({ status: "open" })
    .where(eq(slotsTable.id, booking.slotId));

  const [updatedBooking] = await db
    .update(bookingsTable)
    .set({
      slotId: reserved[0]!.id,
      date: args.newDate,
      time: args.newTime,
      confirmationStatus: "pending",
    })
    .where(eq(bookingsTable.id, booking.id))
    .returning();

  ctx.toolLog.push(
    `modify_booking(#${booking.id}) -> moved to ${args.newDate} ${args.newTime}`,
  );

  return { success: true, booking: updatedBooking };
}

async function reofferToWaitlist(doctorId: number, date: string) {
  const [entry] = await db
    .select()
    .from(waitlistTable)
    .where(
      and(
        eq(waitlistTable.doctorId, doctorId),
        eq(waitlistTable.date, date),
        eq(waitlistTable.fulfilled, false),
      ),
    )
    .orderBy(waitlistTable.createdAt)
    .limit(1);

  if (!entry) return null;

  await db
    .update(waitlistTable)
    .set({ fulfilled: true })
    .where(eq(waitlistTable.id, entry.id));

  return entry;
}

async function cancelBooking(args: { bookingId: number }, ctx: ToolContext) {
  const [booking] = await db
    .select()
    .from(bookingsTable)
    .where(eq(bookingsTable.id, args.bookingId));

  if (!booking || booking.status === "cancelled") {
    ctx.toolLog.push(`cancel_booking(#${args.bookingId}) -> booking not found`);
    return { success: false, reason: "Booking not found." };
  }

  await db
    .update(bookingsTable)
    .set({ status: "cancelled" })
    .where(eq(bookingsTable.id, booking.id));

  await db
    .update(slotsTable)
    .set({ status: "open" })
    .where(eq(slotsTable.id, booking.slotId));

  const reoffered = await reofferToWaitlist(booking.doctorId, booking.date);

  ctx.toolLog.push(
    `cancel_booking(#${booking.id}) -> cancelled, slot released${
      reoffered ? `, reoffered to waitlisted patient ${reoffered.patientEmail}` : ""
    }`,
  );

  return { success: true, reofferedToWaitlist: Boolean(reoffered) };
}

async function insuranceLookup(
  args: { doctorName: string; insurancePlan: string },
  ctx: ToolContext,
) {
  const doctor = await findDoctorByName(args.doctorName);
  if (!doctor) {
    ctx.toolLog.push(`insurance_lookup: no doctor matching "${args.doctorName}"`);
    return { accepted: false, reason: `No doctor found matching "${args.doctorName}".` };
  }

  const accepted = doctor.insurancePlans.some(
    (plan) => plan.toLowerCase() === args.insurancePlan.trim().toLowerCase(),
  );

  ctx.toolLog.push(
    `insurance_lookup(${doctor.name}, ${args.insurancePlan}) -> ${accepted ? "accepted" : "not accepted"}`,
  );

  ctx.bookingDetails.insuranceVerified = true;

  return { accepted, doctorName: doctor.name, acceptedPlans: doctor.insurancePlans };
}

function updateBookingField(
  args: {
    field: keyof Omit<BookingDetailsJson, "insuranceVerified">;
    value: string;
    confidence: BookingFieldConfidence;
    reasonAsked: string;
  },
  ctx: ToolContext,
) {
  ctx.bookingDetails[args.field] = {
    value: args.value,
    confidence: args.confidence,
    reasonAsked: args.reasonAsked,
  };
  ctx.toolLog.push(
    `update_booking_field(${args.field} = "${args.value}", ${args.confidence})`,
  );
  return { success: true };
}

async function joinWaitlist(
  args: { doctorName: string; date: string; patientEmail: string },
  ctx: ToolContext,
) {
  const doctor = await findDoctorByName(args.doctorName);
  if (!doctor) {
    ctx.toolLog.push(`join_waitlist: no doctor matching "${args.doctorName}"`);
    return { success: false, reason: `No doctor found matching "${args.doctorName}".` };
  }

  await db.insert(waitlistTable).values({
    threadId: ctx.threadId,
    doctorId: doctor.id,
    date: args.date,
    patientEmail: args.patientEmail,
  });

  ctx.toolLog.push(`join_waitlist(${doctor.name}, ${args.date}, ${args.patientEmail})`);

  return { success: true };
}

/** Tools that should trigger a "live status" message emitted by the server before they run. */
export const LIVE_STATUS_COPY: Record<string, string> = {
  check_availability: "Checking the schedule\u2026",
  reserve_slot: "Reserving that slot\u2026",
  modify_booking: "Updating your booking\u2026",
  cancel_booking: "Cancelling that booking\u2026",
  insurance_lookup: "Checking with the insurance desk\u2026",
  join_waitlist: "Adding you to the waitlist\u2026",
};

export async function executeTool(
  name: string,
  rawArgs: string,
  ctx: ToolContext,
): Promise<{ result: unknown; escalationRequested: boolean }> {
  const args = rawArgs ? JSON.parse(rawArgs) : {};
  let escalationRequested = false;

  let result: unknown;
  switch (name) {
    case "check_availability":
      result = await checkAvailability(args, ctx);
      break;
    case "reserve_slot":
      result = await reserveSlot(args, ctx);
      break;
    case "modify_booking":
      result = await modifyBooking(args, ctx);
      break;
    case "cancel_booking":
      result = await cancelBooking(args, ctx);
      break;
    case "insurance_lookup":
      result = await insuranceLookup(args, ctx);
      break;
    case "update_booking_field":
      result = updateBookingField(args, ctx);
      break;
    case "join_waitlist":
      result = await joinWaitlist(args, ctx);
      break;
    case "request_escalation":
      ctx.toolLog.push(`request_escalation(${args.reason ?? "no reason given"})`);
      escalationRequested = true;
      result = { success: true };
      break;
    default:
      result = { error: `Unknown tool: ${name}` };
  }

  return { result, escalationRequested };
}

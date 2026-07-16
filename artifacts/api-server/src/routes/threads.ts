import { Router, type IRouter } from "express";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { db, threadsTable } from "@workspace/db";
import {
  GetThreadParams,
  SendMessageParams,
  SendMessageBody,
  EscalateThreadParams,
  CreateThreadResponse,
  GetThreadResponse,
  SendMessageResponse,
  EscalateThreadResponse,
} from "@workspace/api-zod";
import { defaultBookingDetails, defaultSafetyState, makeMessage, DISCLOSURE_MESSAGE_TEXT } from "../lib/agent/state";
import { buildThreadStateResponse } from "../lib/agent/threadState";
import { runAgentTurn } from "../lib/agent/orchestrator";

const router: IRouter = Router();

router.post("/threads", async (_req, res): Promise<void> => {
  const disclosureMessage = makeMessage({
    role: "ai",
    text: DISCLOSURE_MESSAGE_TEXT,
    eyebrow: "Before we start",
    safety: false,
    liveStatus: false,
  });

  const [row] = await db
    .insert(threadsTable)
    .values({
      id: nanoid(),
      disclosureShown: true,
      escalationRequested: false,
      safety: defaultSafetyState(),
      bookingDetails: defaultBookingDetails(),
      messages: [disclosureMessage],
      toolLog: [],
    })
    .returning();

  const state = await buildThreadStateResponse(row!);
  res.status(201).json(CreateThreadResponse.parse(state));
});

router.get("/threads/:id", async (req, res): Promise<void> => {
  const params = GetThreadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.id, params.data.id));

  if (!row) {
    res.status(404).json({ error: "Thread not found" });
    return;
  }

  const state = await buildThreadStateResponse(row);
  res.json(GetThreadResponse.parse(state));
});

router.post("/threads/:id/messages", async (req, res): Promise<void> => {
  const params = SendMessageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = SendMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.id, params.data.id));

  if (!row) {
    res.status(404).json({ error: "Thread not found" });
    return;
  }

  const userMessage = makeMessage({
    role: "user",
    text: body.data.text,
    eyebrow: null,
    safety: false,
    liveStatus: false,
  });

  req.log.info({ threadId: row.id }, "Running booking assistant agent turn");

  const turn = await runAgentTurn({
    threadId: row.id,
    userText: body.data.text,
    history: row.messages,
    bookingDetails: row.bookingDetails,
    safety: row.safety,
  });

  const [updated] = await db
    .update(threadsTable)
    .set({
      messages: [...row.messages, userMessage, ...turn.newMessages],
      bookingDetails: turn.bookingDetails,
      safety: turn.safety,
      toolLog: [...row.toolLog, ...turn.toolLog],
      escalationRequested: row.escalationRequested || turn.escalationRequested,
    })
    .where(eq(threadsTable.id, row.id))
    .returning();

  const state = await buildThreadStateResponse(updated!);
  res.json(SendMessageResponse.parse(state));
});

router.post("/threads/:id/escalate", async (req, res): Promise<void> => {
  const params = EscalateThreadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.id, params.data.id));

  if (!row) {
    res.status(404).json({ error: "Thread not found" });
    return;
  }

  const escalationMessage = makeMessage({
    role: "ai",
    text:
      "You've been connected to our front desk team \u2014 someone will follow up with you shortly. " +
      "Feel free to keep chatting with me in the meantime.",
    eyebrow: "Escalated to a person",
    safety: false,
    liveStatus: false,
  });

  const [updated] = await db
    .update(threadsTable)
    .set({
      escalationRequested: true,
      safety: { ...row.safety, escalationRequested: true },
      messages: [...row.messages, escalationMessage],
    })
    .where(eq(threadsTable.id, row.id))
    .returning();

  const state = await buildThreadStateResponse(updated!);
  res.json(EscalateThreadResponse.parse(state));
});

export default router;

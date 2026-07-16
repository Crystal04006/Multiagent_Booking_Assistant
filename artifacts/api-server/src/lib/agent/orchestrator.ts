import type OpenAI from "openai";
import type { BookingDetailsJson, ChatMessageJson, SafetyStateJson } from "@workspace/db";
import { openai, AGENT_MODEL } from "../openai";
import { buildSystemPrompt } from "./systemPrompt";
import { toolDefinitions, executeTool, LIVE_STATUS_COPY } from "./tools";
import { classifySafety } from "./safety";
import { makeMessage } from "./state";

const MAX_TOOL_ITERATIONS = 6;

export interface AgentTurnInput {
  threadId: string;
  userText: string;
  history: ChatMessageJson[];
  bookingDetails: BookingDetailsJson;
  safety: SafetyStateJson;
}

export interface AgentTurnOutput {
  newMessages: ChatMessageJson[];
  bookingDetails: BookingDetailsJson;
  safety: SafetyStateJson;
  toolLog: string[];
  escalationRequested: boolean;
}

function toOpenAiHistory(
  history: ChatMessageJson[],
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  // Only carry forward plain conversational turns; live-status and safety
  // banner messages are UI presentation, not part of the model's context.
  return history
    .filter((m) => !m.liveStatus)
    .map((m) => ({
      role: m.role === "ai" ? "assistant" : "user",
      content: m.text,
    }));
}

export async function runAgentTurn(input: AgentTurnInput): Promise<AgentTurnOutput> {
  const newMessages: ChatMessageJson[] = [];
  const toolLog: string[] = [];
  const bookingDetails: BookingDetailsJson = structuredClone(input.bookingDetails);
  const safety: SafetyStateJson = structuredClone(input.safety);
  let escalationRequested = false;

  // Stage 1: deterministic safety guardrail, runs before anything else and
  // can short-circuit the whole turn.
  const classification = await classifySafety(input.userText);

  if (classification.redFlagDetected) {
    safety.redFlagDetected = true;
    safety.redFlagReason = classification.redFlagReason;
    safety.escalationRequested = true;
    escalationRequested = true;
    newMessages.push(
      makeMessage({
        role: "ai",
        text:
          "What you're describing could be serious, and I'm not able to help with medical emergencies. " +
          "Please call 911 or go to your nearest emergency room right away. I've also flagged this thread " +
          "so our front desk can follow up \u2014 you can tap \"Talk to a person\" to reach them immediately.",
        eyebrow: "Safety",
        safety: true,
        liveStatus: false,
      }),
    );
    return { newMessages, bookingDetails, safety, toolLog, escalationRequested };
  }

  if (classification.explicitHumanRequest) {
    safety.escalationRequested = true;
    escalationRequested = true;
    newMessages.push(
      makeMessage({
        role: "ai",
        text:
          "Of course \u2014 I've flagged this conversation for our front desk team so a real person can jump in. " +
          "They'll follow up with you shortly.",
        eyebrow: "Escalated to a person",
        safety: false,
        liveStatus: false,
      }),
    );
    return { newMessages, bookingDetails, safety, toolLog, escalationRequested };
  }

  // Stage 2: tool-calling booking/FAQ agent.
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt(bookingDetails) },
    ...toOpenAiHistory(input.history),
    { role: "user", content: input.userText },
  ];

  const toolCtx = { threadId: input.threadId, bookingDetails, toolLog };

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    const response = await openai.chat.completions.create({
      model: AGENT_MODEL,
      messages,
      tools: toolDefinitions,
      temperature: 0.4,
    });

    const choice = response.choices[0];
    const message = choice?.message;

    if (!message) break;

    messages.push(message);

    const toolCalls = message.tool_calls ?? [];
    if (toolCalls.length === 0) {
      if (message.content) {
        newMessages.push(
          makeMessage({
            role: "ai",
            text: message.content,
            eyebrow: null,
            safety: false,
            liveStatus: false,
          }),
        );
      }
      break;
    }

    for (const call of toolCalls) {
      if (call.type !== "function") continue;

      const liveStatusText = LIVE_STATUS_COPY[call.function.name];
      if (liveStatusText) {
        newMessages.push(
          makeMessage({
            role: "ai",
            text: liveStatusText,
            eyebrow: null,
            safety: false,
            liveStatus: true,
          }),
        );
      }

      const { result, escalationRequested: toolEscalation } = await executeTool(
        call.function.name,
        call.function.arguments,
        toolCtx,
      );

      if (toolEscalation) {
        safety.escalationRequested = true;
        escalationRequested = true;
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }

    if (iteration === MAX_TOOL_ITERATIONS - 1) {
      newMessages.push(
        makeMessage({
          role: "ai",
          text:
            "I'm having trouble finishing that automatically \u2014 let me flag this for our front desk so a person can help.",
          eyebrow: "Escalated to a person",
          safety: false,
          liveStatus: false,
        }),
      );
      safety.escalationRequested = true;
      escalationRequested = true;
    }
  }

  if (escalationRequested && toolCtx.toolLog.some((l) => l.startsWith("request_escalation"))) {
    // request_escalation already logged; nothing else to append here, the
    // model's own reply (pushed above) already communicates the handoff.
  }

  return {
    newMessages,
    bookingDetails: toolCtx.bookingDetails,
    safety,
    toolLog,
    escalationRequested,
  };
}

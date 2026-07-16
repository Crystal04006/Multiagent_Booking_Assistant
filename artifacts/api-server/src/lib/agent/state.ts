import type {
  BookingDetailsJson,
  BookingFieldJson,
  ChatMessageJson,
  SafetyStateJson,
} from "@workspace/db";

export function emptyField(): BookingFieldJson {
  return { value: null, confidence: "unconfirmed", reasonAsked: null };
}

export function defaultBookingDetails(): BookingDetailsJson {
  return {
    reason: emptyField(),
    specialty: emptyField(),
    doctor: emptyField(),
    date: emptyField(),
    time: emptyField(),
    email: emptyField(),
    insurancePlan: emptyField(),
    insuranceVerified: false,
  };
}

export function defaultSafetyState(): SafetyStateJson {
  return {
    redFlagDetected: false,
    redFlagReason: null,
    escalationRequested: false,
    failedClarificationCount: 0,
  };
}

export const DISCLOSURE_MESSAGE_TEXT =
  "Hi, I'm Ava, Family Health Clinic's AI booking assistant. I can help you " +
  "schedule a visit, answer questions about the clinic, and check insurance. " +
  "I'm software, not a clinician \u2014 I can't give medical advice, and I can't " +
  "help with emergencies. If this is a medical emergency, call 911 or go to your " +
  "nearest emergency room. You can tap \"Talk to a person\" at any time to reach " +
  "our front desk directly.";

export function makeMessage(
  partial: Omit<ChatMessageJson, "id" | "createdAt">,
): ChatMessageJson {
  return {
    ...partial,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
}

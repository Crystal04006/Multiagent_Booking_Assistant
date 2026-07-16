import { openai, AGENT_MODEL } from "../openai";

export interface SafetyClassification {
  redFlagDetected: boolean;
  redFlagReason: string | null;
  explicitHumanRequest: boolean;
}

const SAFETY_SYSTEM_PROMPT = `You are a safety guardrail for a healthcare clinic's booking chat assistant. You do not talk to the patient \u2014 you only classify their most recent message.

Classify the message for two things:
1. redFlagDetected: true if the message describes symptoms or a situation that could be a medical emergency or urgent safety concern (e.g. chest pain, difficulty breathing, severe bleeding, stroke symptoms, suicidal or self-harm ideation, severe allergic reaction, a baby/infant with high fever or lethargy, overdose, loss of consciousness). Be sensitive \u2014 prefer a false positive over missing a real emergency. Ordinary booking requests, FAQ questions, and mild/chronic symptoms (e.g. "sore throat for two days", "annual checkup") are NOT red flags.
2. explicitHumanRequest: true if the patient is explicitly asking to talk to a human, a real person, staff, or the front desk, rather than the AI.

Respond ONLY with a compact JSON object: {"redFlagDetected": boolean, "redFlagReason": string | null, "explicitHumanRequest": boolean}. redFlagReason should be a short (under 12 words) plain description of the concern, or null if redFlagDetected is false.`;

export async function classifySafety(userText: string): Promise<SafetyClassification> {
  const response = await openai.chat.completions.create({
    model: AGENT_MODEL,
    messages: [
      { role: "system", content: SAFETY_SYSTEM_PROMPT },
      { role: "user", content: userText },
    ],
    response_format: { type: "json_object" },
    temperature: 0,
  });

  const raw = response.choices[0]?.message?.content ?? "{}";

  try {
    const parsed = JSON.parse(raw);
    return {
      redFlagDetected: Boolean(parsed.redFlagDetected),
      redFlagReason:
        typeof parsed.redFlagReason === "string" ? parsed.redFlagReason : null,
      explicitHumanRequest: Boolean(parsed.explicitHumanRequest),
    };
  } catch {
    // Fail safe: if the classifier response is unparseable, don't block the
    // conversation, but also don't claim we checked for red flags.
    return { redFlagDetected: false, redFlagReason: null, explicitHumanRequest: false };
  }
}

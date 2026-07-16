import OpenAI from "openai";

if (!process.env.GROQ_API_KEY) {
  throw new Error(
    "GROQ_API_KEY must be set. Provide your own Groq API key (console.groq.com) via the environment secrets flow.",
  );
}

// Groq exposes an OpenAI-compatible Chat Completions API, so we can reuse the
// standard `openai` SDK by simply pointing it at Groq's base URL.
export const openai = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

// Kept as a single constant so the safety guardrail and the booking agent
// always run on the same model. llama-3.3-70b-versatile has solid tool-calling
// support and a generous free tier on Groq.
export const AGENT_MODEL = "llama-3.3-70b-versatile";

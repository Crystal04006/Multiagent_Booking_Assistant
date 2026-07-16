import type { BookingDetailsJson } from "@workspace/db";

/**
 * Deterministically builds a human-readable transcript summary from the
 * current booking details. We intentionally avoid an extra LLM call here so
 * the summary always exactly matches the structured state shown in the
 * context rail (no risk of the model hallucinating a mismatched recap).
 */
export function buildTranscriptSummary(details: BookingDetailsJson): string {
  const parts: string[] = [];

  if (details.reason.value) {
    parts.push(`Reason for visit: ${details.reason.value}`);
  }
  if (details.specialty.value) {
    parts.push(`Specialty: ${details.specialty.value}`);
  }
  if (details.doctor.value) {
    parts.push(`Doctor: ${details.doctor.value}`);
  }
  if (details.date.value || details.time.value) {
    const when = [details.date.value, details.time.value]
      .filter(Boolean)
      .join(" at ");
    parts.push(`Preferred time: ${when}`);
  }
  if (details.insurancePlan.value) {
    parts.push(
      `Insurance: ${details.insurancePlan.value}${
        details.insuranceVerified ? " (verified)" : " (not yet verified)"
      }`,
    );
  }
  if (details.email.value) {
    parts.push(`Contact email: ${details.email.value}`);
  }

  if (parts.length === 0) {
    return "No booking details collected yet.";
  }

  return parts.join(" \u2022 ");
}

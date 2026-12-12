export interface PlaybookInput {
  name?: string;
  description?: string;
  rules?: string[];
}

/** Validate at the API boundary; unknown fields are ignored. */
export function parsePlaybookInput(value: unknown, creating: boolean): PlaybookInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RangeError("Invalid playbook data.");
  const input = value as Record<string, unknown>;
  const result: PlaybookInput = {};
  if (creating || input.name !== undefined) {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 200)
      throw new RangeError("Playbook name must contain 1–200 characters.");
    result.name = input.name.trim();
  }
  if (input.description !== undefined) {
    if (typeof input.description !== "string" || input.description.length > 5000)
      throw new RangeError("Description must be at most 5,000 characters.");
    result.description = input.description;
  }
  if (input.rules !== undefined) {
    if (
      !Array.isArray(input.rules) ||
      input.rules.length > 100 ||
      input.rules.some(
        (rule) => typeof rule !== "string" || !rule.trim() || rule.length > 500,
      )
    )
      throw new RangeError("Provide at most 100 nonempty rules, each at most 500 characters.");
    // Preserve exact text because stored assessments use rule text as identity.
    result.rules = [...new Set(input.rules as string[])];
  }
  return result;
}

export class CorrectionInputError extends Error {}

export function parseRequiredInteger(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new CorrectionInputError(`${field} must be a non-negative integer.`);
  }
  return value;
}

export function parseBoolean(value: unknown, field: string) {
  if (value === undefined) return false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new CorrectionInputError(`${field} must be a boolean.`);
}

export function parseDate(value: unknown, field: string) {
  if (value === undefined || value === null || value === "") return new Date();
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new CorrectionInputError(`${field} must be a valid date.`);
  return parsed;
}

export function parseEvidence(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") return { description: value };
  if (Array.isArray(value)) return { items: value };
  return { value };
}

export function parseCorrectionVotes(value: unknown, partyIds: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CorrectionInputError("votes must be an object keyed by party ID.");
  }
  const votes = value as Record<string, unknown>;
  const known = new Set(partyIds);
  const unknown = Object.keys(votes).filter((id) => !known.has(id)).sort();
  if (unknown.length) throw new CorrectionInputError(`Unknown party ID(s): ${unknown.join(", ")}`);
  const missing = partyIds.filter((id) => !Object.hasOwn(votes, id));
  if (missing.length) throw new CorrectionInputError(`Missing party vote value(s): ${missing.join(", ")}. Missing values are not zero.`);
  return partyIds.map((partyId) => ({ partyId, votes: parseRequiredInteger(votes[partyId], `${partyId} votes`) }));
}

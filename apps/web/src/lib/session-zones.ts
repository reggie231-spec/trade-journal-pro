/** Limited, explicit zone choices keep custom windows predictable. */
export const SESSION_ZONES = [
  { id: "Africa/Lagos", label: "Nigeria (WAT)" },
  { id: "Europe/London", label: "London" },
  { id: "America/New_York", label: "New York" },
  { id: "Asia/Tokyo", label: "Tokyo" },
  { id: "UTC", label: "UTC" },
] as const;

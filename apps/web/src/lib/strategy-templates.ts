export interface StrategyTemplate {
  name: string;
  description: string;
  rules: readonly string[];
}

/** Optional starting points only. No strategy is installed or assigned automatically. */
export const STRATEGY_TEMPLATES: readonly StrategyTemplate[] = [
  {
    name: "Trend continuation",
    description: "Editable research checklist for a trend-following setup.",
    rules: [
      "Higher-timeframe direction recorded before entry",
      "Entry confirmation matches my plan",
      "Invalidation and target recorded before entry",
      "Position size respects my risk limit",
    ],
  },
  {
    name: "Range / breakout",
    description: "Editable checklist for a range or breakout setup.",
    rules: [
      "Range boundaries recorded before entry",
      "Breakout or rejection confirmation matches my plan",
      "Invalidation and target recorded before entry",
      "Position size respects my risk limit",
    ],
  },
  {
    name: "CRT / DOL (optional)",
    description: "Manual research checklist; not an automated signal or verified trading edge.",
    rules: [
      "Weekly context and intended draw on liquidity documented",
      "Daily CRT range and direction documented",
      "H4 CRT alignment or conflict documented",
      "Liquidity sweep and confirmation evidence recorded",
      "Key-time window and timezone recorded",
      "Entry, invalidation, target and risk recorded",
    ],
  },
];

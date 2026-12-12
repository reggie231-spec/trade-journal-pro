import { describe, expect, it } from "vitest";
import { essentialDashboardArrangement, visibleCardIds } from "../src/lib/dashboard-layout";

describe("essential dashboard", () => {
  it("keeps actionable performance and review cards visible with no lost cards", () => {
    const ids = Array.from({length:16},(_,i)=>"widget-"+i);
    const layout = essentialDashboardArrangement(ids);
    expect(visibleCardIds(layout)).toEqual([0,1,2,4,12,10,6,8,9].map(i=>"widget-"+i));
    expect(layout.order).toHaveLength(16);
    expect(layout.hidden).toHaveLength(7);
  });
});

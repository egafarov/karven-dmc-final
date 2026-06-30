import { describe, it, expect } from "vitest";
import { suggestVehicle } from "./vehicles";

const fleet = [
  { name: "Sedan", max_capacity: 3 }, { name: "Van", max_capacity: 7 },
  { name: "Sprinter", max_capacity: 14 }, { name: "Midi-bus", max_capacity: 32 }, { name: "Big bus", max_capacity: 50 },
];

describe("suggestVehicle", () => {
  it("smallest vehicle that fits the group", () => {
    expect(suggestVehicle(fleet, 2).vehicle?.name).toBe("Sedan");
    expect(suggestVehicle(fleet, 7).vehicle?.name).toBe("Van");
    expect(suggestVehicle(fleet, 11).vehicle?.name).toBe("Sprinter"); // 10+1
    expect(suggestVehicle(fleet, 20).vehicle?.name).toBe("Midi-bus");
  });
  it("over-capacity returns biggest with flag", () => {
    const s = suggestVehicle(fleet, 60);
    expect(s.vehicle?.name).toBe("Big bus");
    expect(s.overCapacity).toBe(true);
  });
  it("fits exactly = not over capacity", () => {
    expect(suggestVehicle(fleet, 50).overCapacity).toBe(false);
  });
  it("ignores inactive / zero-capacity vehicles", () => {
    expect(suggestVehicle([{ name: "X", max_capacity: 10, active: false }, { name: "Van", max_capacity: 7 }], 5).vehicle?.name).toBe("Van");
    expect(suggestVehicle([], 5).vehicle).toBe(null);
  });
});

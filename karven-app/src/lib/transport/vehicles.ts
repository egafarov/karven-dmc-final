// Vehicle suggestion — PURE, no DB. Tested in vehicles.test.ts.
// Transport cost is manual in this version; this only suggests a vehicle by group size and flags
// over-capacity (warns but allows).

export const VEHICLE_CATEGORIES = ["Sedan", "Van", "Minibus", "Midibus", "Coach", "Other"] as const;

export interface Vehicle { id?: string; name: string; max_capacity: number; active?: boolean }

/** Smallest active vehicle that fits `pax`. If none fits, returns the largest with overCapacity=true. */
export function suggestVehicle(vehicles: Vehicle[], pax: number): { vehicle: Vehicle | null; overCapacity: boolean } {
  const list = (vehicles ?? []).filter((v) => v.active !== false && (Number(v.max_capacity) || 0) > 0)
    .sort((a, b) => (Number(a.max_capacity) || 0) - (Number(b.max_capacity) || 0));
  if (list.length === 0) return { vehicle: null, overCapacity: false };
  const p = Number(pax) || 0;
  const fit = list.find((v) => (Number(v.max_capacity) || 0) >= p);
  if (fit) return { vehicle: fit, overCapacity: false };
  return { vehicle: list[list.length - 1], overCapacity: true }; // biggest, but pax exceeds it
}

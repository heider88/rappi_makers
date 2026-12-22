import fs from "node:fs";
import path from "node:path";
import type { CleanAvailabilityDataset } from "@/types/availability";

let cachedDataset: CleanAvailabilityDataset | null = null;
let cachedLodo5mMap: Map<number, number> | null = null;

/**
 * Loads the read-only cleaned JSON database from database/clean/availability-clean.json.
 * Cached in module memory for sub-millisecond warm serverless executions.
 */
export function getDataset(): CleanAvailabilityDataset {
  if (cachedDataset) return cachedDataset;
  const filePath = path.join(
    process.cwd(),
    "database/clean/availability-clean.json"
  );
  const raw = fs.readFileSync(filePath, "utf8");
  cachedDataset = JSON.parse(raw) as CleanAvailabilityDataset;
  cachedLodo5mMap = null;
  return cachedDataset;
}

export function getBaselineLookup(ds: CleanAvailabilityDataset) {
  const map = new Map<
    number,
    { label: string; median: number; p25: number; p75: number; mean: number }
  >();
  for (const [slot, label, median, p25, p75, mean] of ds.baseline5m) {
    map.set(slot, { label, median, p25, p75, mean });
  }
  return map;
}

/**
 * Returns a lookup map from 5-minute bucket epoch -> Leave-One-Day-Out (LODO)
 * same-day-type expected baseline value computed during prepare-data.ts.
 */
export function getLodoExpectedBy5mBucket(
  ds: CleanAvailabilityDataset
): Map<number, number> {
  if (cachedLodo5mMap) return cachedLodo5mMap;
  const map = new Map<number, number>();
  for (const [bEpoch, , , , , lodoExpected] of ds.rollup5m) {
    map.set(bEpoch, lodoExpected);
  }
  cachedLodo5mMap = map;
  return map;
}

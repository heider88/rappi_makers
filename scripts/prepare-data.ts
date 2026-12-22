import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AvailabilityIncidentRecord,
  CleanAvailabilityDataset,
  DailySummaryRecord,
  IncidentSeverity,
  TelemetryGapRecord,
} from "../src/lib/types";

const DATA_DIR = path.resolve(process.cwd(), "data");
const OUTPUT_FILE = path.resolve(process.cwd(), "src/data/availability-clean.json");

// Colombia is fixed UTC-5 year-round (no DST)
const COLOMBIA_OFFSET_SEC = -5 * 3600;
const DAY_NAMES_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function epochToColombiaParts(epochSec: number) {
  const localMs = (epochSec + COLOMBIA_OFFSET_SEC) * 1000;
  const d = new Date(localMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const seconds = d.getUTCSeconds();
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const dowIdx = d.getUTCDay();

  return {
    date: `${year}-${month}-${day}`,
    time: `${hh}:${mm}:${ss}`,
    hhmm: `${hh}:${mm}`,
    iso: `${year}-${month}-${day}T${hh}:${mm}:${ss}-05:00`,
    readable: `${year}-${month}-${day} ${hh}:${mm}:${ss}`,
    hours,
    minutes,
    seconds,
    minutesOfDay: hours * 60 + minutes,
    slot5m: Math.floor((hours * 60 + minutes) / 5),
    dayOfWeek: DAY_NAMES_ES[dowIdx],
    isWeekend: dowIdx === 0 || dowIdx === 6,
  };
}

function parseSignalFxTimestamp(rawHeader: string): number {
  const match = rawHeader
    .trim()
    .match(/^([A-Za-z]{3} [A-Za-z]{3} \d{2} \d{4} \d{2}:\d{2}:\d{2}) GMT([+-]\d{4})/);
  if (!match) {
    throw new Error(`Unparseable timestamp column header: "${rawHeader}"`);
  }
  const ms = Date.parse(`${match[1]} GMT${match[2]}`);
  if (Number.isNaN(ms)) {
    throw new Error(`Date.parse failed on: "${rawHeader}"`);
  }
  return Math.floor(ms / 1000);
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return Math.round(sorted[base] + rest * (sorted[base + 1] - sorted[base]));
  }
  return sorted[base];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function main() {
  console.log("🔍 Scanning raw CSV files in:", DATA_DIR);
  if (!fs.existsSync(DATA_DIR)) {
    throw new Error(`Data directory not found: ${DATA_DIR}`);
  }

  let ignoredMacosxFiles = 0;
  const macosxDir = path.join(DATA_DIR, "__MACOSX");
  if (fs.existsSync(macosxDir)) {
    ignoredMacosxFiles = fs
      .readdirSync(macosxDir)
      .filter((f) => !f.startsWith(".") || f.startsWith("._")).length;
  }

  const entries = fs
    .readdirSync(DATA_DIR, { withFileTypes: true })
    .filter(
      (e) =>
        e.isFile() &&
        e.name.toLowerCase().endsWith(".csv") &&
        !e.name.startsWith("._")
    )
    .map((e) => e.name)
    .sort();

  const shaMap = new Map<string, string>();
  const exactDuplicateFilesRemoved: string[] = [];

  const pointMap = new Map<number, number>();
  let rawObservationsTotal = 0;
  let overlappingObservationsDeduplicated = 0;
  let valueConflictsOnOverlap = 0;
  let metricName = "synthetic_monitoring_visible_stores";
  let plotName = "NOW";

  for (const fileName of entries) {
    const fullPath = path.join(DATA_DIR, fileName);
    const buf = fs.readFileSync(fullPath);
    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    if (shaMap.has(hash)) {
      exactDuplicateFilesRemoved.push(`${fileName} (duplicado exacto de ${shaMap.get(hash)})`);
    } else {
      shaMap.set(hash, fileName);
    }

    const content = buf.toString("utf8").trim();
    const lines = content.split(/\r?\n/);
    if (lines.length < 2) {
      throw new Error(`Unexpected line count in ${fileName}: ${lines.length}`);
    }

    const headers = lines[0].split(",");
    const values = lines[1].split(",");
    if (headers.length !== values.length) {
      throw new Error(
        `Header/value column mismatch in ${fileName}: ${headers.length} vs ${values.length}`
      );
    }

    plotName = values[0] || plotName;
    metricName = values[1] || metricName;

    for (let i = 4; i < headers.length; i++) {
      const epoch = parseSignalFxTimestamp(headers[i]);
      const val = Number.parseInt(values[i], 10);
      if (Number.isNaN(val)) {
        throw new Error(`Invalid integer value "${values[i]}" in ${fileName} col ${i}`);
      }
      rawObservationsTotal++;

      const prev = pointMap.get(epoch);
      if (prev !== undefined) {
        overlappingObservationsDeduplicated++;
        if (prev !== val) {
          valueConflictsOnOverlap++;
        }
      } else {
        pointMap.set(epoch, val);
      }
    }
  }

  const sortedEpochs = Array.from(pointMap.keys()).sort((a, b) => a - b);
  const points: Array<{ epoch: number; val: number }> = sortedEpochs.map((epoch) => ({
    epoch,
    val: pointMap.get(epoch)!,
  }));

  console.log(
    `✅ Parsed ${entries.length} CSV files -> ${rawObservationsTotal} raw cells -> ${points.length} unique 10s points (${valueConflictsOnOverlap} conflicts)`
  );

  // 1. Build 10s contiguous segments and detect timeline gaps (> 10s)
  const segments10s: Array<[number, number[]]> = [];
  const gaps: TelemetryGapRecord[] = [];
  let scheduledOvernightBlackouts = 0;
  let unplannedTelemetryGaps = 0;
  let missingActivePointsEstimate = 0;

  if (points.length > 0) {
    let segStart = points[0].epoch;
    let currentVals: number[] = [points[0].val];

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const diff = curr.epoch - prev.epoch;

      if (diff === 10) {
        currentVals.push(curr.val);
      } else {
        segments10s.push([segStart, currentVals]);

        const fromParts = epochToColombiaParts(prev.epoch);
        const toParts = epochToColombiaParts(curr.epoch);
        const missingPts = Math.max(0, Math.round(diff / 10) - 1);

        let gapType: TelemetryGapRecord["type"] = "intraday_dropout";
        let explanation = `Micro-corte intradía de telemetría (${round1(diff / 60)} min sin muestras).`;

        if (diff >= 18000) {
          gapType = "overnight_schedule";
          scheduledOvernightBlackouts++;
          explanation =
            "Ventana nocturna programada de silenciamiento del monitoreo sintético (~00:06 a ~06:11 COT).";
        } else if (diff >= 1800) {
          gapType = "missing_export_hour";
          unplannedTelemetryGaps++;
          missingActivePointsEstimate += missingPts;
          explanation =
            "Ventana horaria ausente en exportación (59m 40s sin muestras inmediatamente después de incidente vespertino).";
        } else {
          unplannedTelemetryGaps++;
          missingActivePointsEstimate += missingPts;
        }

        gaps.push({
          id: `gap-${gaps.length + 1}`,
          fromEpoch: prev.epoch,
          toEpoch: curr.epoch,
          fromColombia: fromParts.readable,
          toColombia: toParts.readable,
          date: fromParts.date,
          durationSec: diff,
          durationMinutes: round1(diff / 60),
          missingPoints: missingPts,
          valueBefore: prev.val,
          valueAfter: curr.val,
          type: gapType,
          explanation,
        });

        segStart = curr.epoch;
        currentVals = [curr.val];
      }
    }
    segments10s.push([segStart, currentVals]);
  }

  // 2. Compute 5-minute Time-of-Day Expected Baseline across the 11 days
  // Also compute weekday vs weekend slot medians so Sunday late-opening mornings
  // are not misclassified as outages.
  const slotDayValues = new Map<
    number,
    Map<string, { isWeekend: boolean; vals: number[] }>
  >();
  for (const pt of points) {
    const parts = epochToColombiaParts(pt.epoch);
    let byDate = slotDayValues.get(parts.slot5m);
    if (!byDate) {
      byDate = new Map();
      slotDayValues.set(parts.slot5m, byDate);
    }
    let entry = byDate.get(parts.date);
    if (!entry) {
      entry = { isWeekend: parts.isWeekend, vals: [] };
      byDate.set(parts.date, entry);
    }
    entry.vals.push(pt.val);
  }

  const baselineBySlot = new Map<
    number,
    {
      label: string;
      median: number;
      p25: number;
      p75: number;
      mean: number;
      weekdayMedian: number;
      weekendMedian: number;
      days: number;
    }
  >();
  const baseline5m: CleanAvailabilityDataset["baseline5m"] = [];

  for (let slot = 0; slot < 288; slot++) {
    const byDate = slotDayValues.get(slot);
    if (!byDate || byDate.size === 0) continue;

    const dailySlotMeans: number[] = [];
    const weekdayMeans: number[] = [];
    const weekendMeans: number[] = [];
    for (const { isWeekend, vals } of byDate.values()) {
      const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      dailySlotMeans.push(avg);
      if (isWeekend) weekendMeans.push(avg);
      else weekdayMeans.push(avg);
    }
    dailySlotMeans.sort((a, b) => a - b);
    weekdayMeans.sort((a, b) => a - b);
    weekendMeans.sort((a, b) => a - b);

    const totalMinutes = slot * 5;
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const mm = String(totalMinutes % 60).padStart(2, "0");
    const label = `${hh}:${mm}`;

    const median = quantile(dailySlotMeans, 0.5);
    const p25 = quantile(dailySlotMeans, 0.25);
    const p75 = quantile(dailySlotMeans, 0.75);
    const mean = Math.round(
      dailySlotMeans.reduce((a, b) => a + b, 0) / dailySlotMeans.length
    );
    const weekdayMedian =
      weekdayMeans.length > 0 ? quantile(weekdayMeans, 0.5) : median;
    const weekendMedian =
      weekendMeans.length > 0 ? quantile(weekendMeans, 0.5) : median;

    baselineBySlot.set(slot, {
      label,
      median,
      p25,
      p75,
      mean,
      weekdayMedian,
      weekendMedian,
      days: dailySlotMeans.length,
    });
    baseline5m.push([slot, label, median, p25, p75, mean, dailySlotMeans.length]);
  }

  // Helper to get expected baseline at any epoch (day-type aware for accuracy)
  function getExpectedAtEpoch(epoch: number, dayTypeAware = false): number {
    const { slot5m, isWeekend } = epochToColombiaParts(epoch);
    const b = baselineBySlot.get(slot5m);
    if (!b) return 0;
    if (dayTypeAware) {
      return isWeekend ? b.weekendMedian : b.weekdayMedian;
    }
    return b.median;
  }

  // 3. Build 5-minute and 1-hour precomputed rollups
  const map5m = new Map<number, number[]>();
  const map1h = new Map<number, number[]>();
  const mapDaily = new Map<string, Array<{ epoch: number; val: number; parts: ReturnType<typeof epochToColombiaParts> }>>();

  for (const pt of points) {
    const b5 = Math.floor(pt.epoch / 300) * 300;
    let a5 = map5m.get(b5);
    if (!a5) {
      a5 = [];
      map5m.set(b5, a5);
    }
    a5.push(pt.val);

    const b1h = Math.floor(pt.epoch / 3600) * 3600;
    let a1h = map1h.get(b1h);
    if (!a1h) {
      a1h = [];
      map1h.set(b1h, a1h);
    }
    a1h.push(pt.val);

    const parts = epochToColombiaParts(pt.epoch);
    let dArr = mapDaily.get(parts.date);
    if (!dArr) {
      dArr = [];
      mapDaily.set(parts.date, dArr);
    }
    dArr.push({ epoch: pt.epoch, val: pt.val, parts });
  }

  const rollup5m: CleanAvailabilityDataset["rollup5m"] = Array.from(map5m.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bucketEpoch, vals]) => {
      let minV = vals[0];
      let maxV = vals[0];
      let sum = 0;
      for (const v of vals) {
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
        sum += v;
      }
      const avg = Math.round(sum / vals.length);
      const expected = getExpectedAtEpoch(bucketEpoch);
      const availPct =
        expected > 0 ? round1(Math.min(100, (avg / expected) * 100)) : 100;
      return [bucketEpoch, minV, maxV, avg, vals.length, expected, availPct];
    });

  const rollup1h: CleanAvailabilityDataset["rollup1h"] = Array.from(map1h.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hourEpoch, vals]) => {
      let minV = vals[0];
      let maxV = vals[0];
      let sum = 0;
      for (const v of vals) {
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
        sum += v;
      }
      const avg = Math.round(sum / vals.length);
      // Average expected across all 12 5m slots in this hour
      const hourParts = epochToColombiaParts(hourEpoch);
      const baseSlot = hourParts.hours * 12;
      const slotMedians: number[] = [];
      for (let s = baseSlot; s < baseSlot + 12; s++) {
        const b = baselineBySlot.get(s);
        if (b && b.median > 0) slotMedians.push(b.median);
      }
      const expected =
        slotMedians.length > 0
          ? Math.round(slotMedians.reduce((a, b) => a + b, 0) / slotMedians.length)
          : 0;
      const availPct =
        expected > 0 ? round1(Math.min(100, (avg / expected) * 100)) : 100;
      return [hourEpoch, minV, maxV, avg, vals.length, expected, availPct];
    });

  // 4. Automatic Incident / Outage Detection on 10-second points
  // Uses day-type-aware baseline + baseline-normalized health ratio H(t) = val(t)/expected(t)
  // so regular evening store-closing ramps (22:30-23:30) are NOT false-flagged.
  interface RawFlaggedPoint {
    idx: number;
    epoch: number;
    val: number;
    expected: number;
    trailingPeak: number;
    healthRatio: number;
    trailingMaxHealthRatio: number;
    dropVsBaselinePct: number;
    dropVsPeakPct: number;
    normalizedDropPct: number;
    parts: ReturnType<typeof epochToColombiaParts>;
  }

  const pointMeta = points.map((pt) => {
    const parts = epochToColombiaParts(pt.epoch);
    const expected = getExpectedAtEpoch(pt.epoch, true);
    const healthRatio = expected > 0 ? pt.val / expected : 1;
    return { epoch: pt.epoch, val: pt.val, parts, expected, healthRatio };
  });

  const flagged: RawFlaggedPoint[] = [];
  let windowLeft = 0;
  for (let i = 0; i < pointMeta.length; i++) {
    const pm = pointMeta[i];
    while (windowLeft < i && pm.epoch - pointMeta[windowLeft].epoch > 1200) {
      windowLeft++;
    }

    // Active commercial window: 09:00 (540m) to 23:00 (1380m) where expected >= 500,000
    if (pm.parts.minutesOfDay < 540 || pm.parts.minutesOfDay > 1380) continue;
    if (pm.expected < 500000) continue;

    let trailingPeak = pm.val;
    let trailingMaxHealth = pm.healthRatio;
    for (let j = windowLeft; j <= i; j++) {
      if (pointMeta[j].val > trailingPeak) trailingPeak = pointMeta[j].val;
      if (pointMeta[j].healthRatio > trailingMaxHealth) {
        trailingMaxHealth = pointMeta[j].healthRatio;
      }
    }

    const dropVsBaselinePct = ((pm.expected - pm.val) / pm.expected) * 100;
    const dropVsPeakPct =
      trailingPeak > 0 ? ((trailingPeak - pm.val) / trailingPeak) * 100 : 0;
    const normalizedDropPct =
      trailingMaxHealth > 0
        ? ((trailingMaxHealth - pm.healthRatio) / trailingMaxHealth) * 100
        : 0;

    // Real operational drop:
    // Either >= 20% below expected day-type curve, OR sudden >= 15% normalized drop while at least 12% below baseline
    if (
      dropVsBaselinePct >= 20 ||
      (normalizedDropPct >= 15 && dropVsBaselinePct >= 12)
    ) {
      flagged.push({
        idx: i,
        epoch: pm.epoch,
        val: pm.val,
        expected: pm.expected,
        trailingPeak,
        healthRatio: pm.healthRatio,
        trailingMaxHealthRatio: trailingMaxHealth,
        dropVsBaselinePct,
        dropVsPeakPct,
        normalizedDropPct,
        parts: pm.parts,
      });
    }
  }

  // Group contiguous or near-contiguous flagged points (merge within 10 minutes = 600s on same date)
  const clusters: RawFlaggedPoint[][] = [];
  for (const fp of flagged) {
    const lastCluster = clusters[clusters.length - 1];
    if (
      lastCluster &&
      fp.parts.date === lastCluster[lastCluster.length - 1].parts.date &&
      fp.epoch - lastCluster[lastCluster.length - 1].epoch <= 600
    ) {
      lastCluster.push(fp);
    } else {
      clusters.push([fp]);
    }
  }

  const incidents: AvailabilityIncidentRecord[] = [];
  for (const cluster of clusters) {
    const startPt = cluster[0];
    const endPt = cluster[cluster.length - 1];
    const durationSec = endPt.epoch - startPt.epoch + 10;

    // Filter out sub-3-minute micro-jitters
    if (durationSec < 180 || cluster.length < 15) continue;

    let troughPt = cluster[0];
    let maxDropBase = 0;
    let maxDropPeak = 0;
    let maxNormDrop = 0;
    let prePeak = 0;
    let sumAvailPct = 0;

    for (const c of cluster) {
      if (c.dropVsBaselinePct > troughPt.dropVsBaselinePct) troughPt = c;
      if (c.dropVsBaselinePct > maxDropBase) maxDropBase = c.dropVsBaselinePct;
      if (c.dropVsPeakPct > maxDropPeak) maxDropPeak = c.dropVsPeakPct;
      if (c.normalizedDropPct > maxNormDrop) maxNormDrop = c.normalizedDropPct;
      if (c.trailingPeak > prePeak) prePeak = c.trailingPeak;
      sumAvailPct += Math.min(100, (c.val / c.expected) * 100);
    }

    const effectiveMaxDrop = Math.max(maxDropBase, maxNormDrop);
    if (effectiveMaxDrop < 16) continue;

    let severity: IncidentSeverity = "moderate";
    if (maxDropBase >= 45 || maxNormDrop >= 45) {
      severity = "critical";
    } else if (
      maxDropBase >= 26 ||
      maxNormDrop >= 26 ||
      (durationSec >= 3600 && maxDropBase >= 22)
    ) {
      severity = "major";
    }

    // Check if there is a missing export gap right after endPt
    const nextPt = points[endPt.idx + 1];
    const followedByGap = nextPt ? nextPt.epoch - endPt.epoch > 60 : false;
    const recovered = !followedByGap;

    const lostStores = Math.max(0, troughPt.expected - troughPt.val);

    const notesParts: string[] = [];
    if (maxNormDrop >= 25) {
      notesParts.push(
        `Caída súbita de -${round1(maxDropPeak)}% desde pico previo (${prePeak.toLocaleString("en-US")} → ${troughPt.val.toLocaleString("en-US")})`
      );
    } else {
      notesParts.push(
        `Degradación sostenida de -${round1(maxDropBase)}% bajo la línea base esperada (${troughPt.expected.toLocaleString("en-US")}) a las ${troughPt.parts.hhmm}`
      );
    }
    if (followedByGap) {
      notesParts.push(
        "Seguido inmediatamente por brecha de exportación sin datos (59m 40s)"
      );
    }

    incidents.push({
      id: `inc-${incidents.length + 1}`,
      date: startPt.parts.date,
      dayOfWeek: startPt.parts.dayOfWeek,
      startEpoch: startPt.epoch,
      endEpoch: endPt.epoch,
      troughEpoch: troughPt.epoch,
      startColombia: startPt.parts.readable,
      endColombia: endPt.parts.readable,
      troughColombia: troughPt.parts.readable,
      durationMinutes: round1(durationSec / 60),
      severity,
      preIncidentPeak: prePeak,
      troughVisibleStores: troughPt.val,
      expectedBaselineAtTrough: troughPt.expected,
      estimatedLostStoresAtTrough: lostStores,
      maxDropVsBaselinePct: round1(Math.max(0, maxDropBase)),
      maxDropVsPrePeakPct: round1(Math.max(0, maxDropPeak)),
      avgAvailabilityDuringIncidentPct: round1(sumAvailPct / cluster.length),
      recovered,
      notes: notesParts.join(". ") + ".",
    });
  }

  // 5. Compute Daily Summary Records (Feb 01 .. Feb 11)
  const dates = Array.from(mapDaily.keys()).sort();
  const daily: DailySummaryRecord[] = dates.map((date) => {
    const dayPts = mapDaily.get(date)!;
    const first = dayPts[0];
    const last = dayPts[dayPts.length - 1];
    const isPartialDay = last.parts.hours < 23;

    // Expected active observations: full day ~06:11:20 to 23:59:50 + 00:00:00 to 00:06:30 (~6,452 pts)
    // Compute span-based expected points excluding scheduled overnight 00:06:30..06:11:20
    let expectedObs = 6452;
    if (date === "2026-02-01") {
      // Feb 01 starts at 06:11:20 (no 00:00..00:06 tail from Jan 31) -> 6,412 pts
      expectedObs = 6412;
    } else if (isPartialDay) {
      // Feb 11: 00:00:00..00:06:30 (40 pts) + 06:11:20..15:00:00 (3,173 pts) = 3,213 pts
      expectedObs = 3213;
    }

    const vals = dayPts.map((p) => p.val);
    const sortedVals = [...vals].sort((a, b) => a - b);
    const sum = vals.reduce((a, b) => a + b, 0);

    let peakPt = dayPts[0];
    for (const p of dayPts) {
      if (p.val > peakPt.val) peakPt = p;
    }

    // Active business hours stats (08:30 to 23:00)
    const activePts = dayPts.filter(
      (p) => p.parts.minutesOfDay >= 510 && p.parts.minutesOfDay <= 1380
    );
    let minActivePt = activePts[0] ?? dayPts[0];
    let relAvailSum = 0;
    let slaCompliantCount = 0;
    let worstDropPct = 0;

    for (const p of activePts) {
      if (p.val < minActivePt.val) minActivePt = p;
      const exp = baselineBySlot.get(p.parts.slot5m)?.median ?? 0;
      if (exp > 0) {
        const ratioPct = (p.val / exp) * 100;
        relAvailSum += Math.min(100, ratioPct);
        if (ratioPct >= 85) slaCompliantCount++;
        const drop = 100 - ratioPct;
        if (drop > worstDropPct) worstDropPct = drop;
      } else {
        relAvailSum += 100;
        slaCompliantCount++;
      }
    }

    const dayIncidents = incidents.filter((inc) => inc.date === date);

    return {
      date,
      dayOfWeek: first.parts.dayOfWeek,
      isWeekend: first.parts.isWeekend,
      isPartialDay,
      firstTime: first.parts.time,
      lastTime: last.parts.time,
      observationsCount: dayPts.length,
      expectedObservationsCount: expectedObs,
      telemetryCoveragePct: round2(
        Math.min(100, (dayPts.length / expectedObs) * 100)
      ),
      avgVisibleStores: Math.round(sum / dayPts.length),
      medianVisibleStores: quantile(sortedVals, 0.5),
      peakVisibleStores: peakPt.val,
      peakTime: peakPt.parts.time,
      minActiveVisibleStores: minActivePt.val,
      minActiveTime: minActivePt.parts.time,
      avgRelativeAvailabilityPct:
        activePts.length > 0 ? round1(relAvailSum / activePts.length) : 100,
      slaCompliancePct:
        activePts.length > 0
          ? round1((slaCompliantCount / activePts.length) * 100)
          : 100,
      worstDropPct: round1(worstDropPct),
      incidentCount: dayIncidents.length,
    };
  });

  const minEpoch = points[0].epoch;
  const maxEpoch = points[points.length - 1].epoch;
  const activeTelemetryCoveragePct = round2(
    (points.length / (points.length + missingActivePointsEstimate)) * 100
  );

  const dataset: CleanAvailabilityDataset = {
    meta: {
      metricName,
      plotName,
      timezone: "America/Bogota (GMT-05:00)",
      utcOffsetHours: -5,
      sampleIntervalSec: 10,
      minEpoch,
      maxEpoch,
      minIsoColombia: epochToColombiaParts(minEpoch).iso,
      maxIsoColombia: epochToColombiaParts(maxEpoch).iso,
      calendarDaysCount: dates.length,
      dates,
      cleaningAudit: {
        rawCsvFilesScanned: entries.length,
        ignoredMacosxFiles,
        exactDuplicateFilesRemoved,
        rawObservationsTotal,
        overlappingObservationsDeduplicated,
        valueConflictsOnOverlap,
        cleanUniqueObservations: points.length,
        contiguous10sSegmentsCount: segments10s.length,
        scheduledOvernightBlackouts,
        unplannedTelemetryGaps,
        missingActivePointsEstimate,
        activeTelemetryCoveragePct,
      },
    },
    segments10s,
    baseline5m,
    rollup5m,
    rollup1h,
    daily,
    gaps,
    incidents,
  };

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  const serialized = JSON.stringify(dataset);
  fs.writeFileSync(OUTPUT_FILE, serialized, "utf8");

  const sizeKb = (Buffer.byteLength(serialized, "utf8") / 1024).toFixed(1);
  console.log(`📦 Wrote ${OUTPUT_FILE} (${sizeKb} KB)`);
  console.log(`🚨 Detected ${incidents.length} incidents:`);
  for (const inc of incidents) {
    console.log(
      `   - [${inc.severity.toUpperCase()}] ${inc.id}: ${inc.startColombia} -> ${inc.endColombia} (${inc.durationMinutes}m) | BaseDrop: -${inc.maxDropVsBaselinePct}% | PeakDrop: -${inc.maxDropVsPrePeakPct}% | Trough: ${inc.troughVisibleStores.toLocaleString("en-US")}`
    );
  }
}

main();

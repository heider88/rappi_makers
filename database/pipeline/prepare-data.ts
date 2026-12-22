import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AvailabilityIncidentRecord,
  CleanAvailabilityDataset,
  DailySummaryRecord,
  IncidentSeverity,
  TelemetryGapRecord,
} from "../../src/types/availability";

const DATA_DIR = path.resolve(process.cwd(), "database/raw");
const OUTPUT_FILE = path.resolve(
  process.cwd(),
  "database/clean/availability-clean.json"
);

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
    .match(
      /^([A-Za-z]{3} [A-Za-z]{3} \d{2} \d{4} \d{2}:\d{2}:\d{2}) GMT([+-]\d{4})/
    );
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

function medianExact(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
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
      exactDuplicateFilesRemoved.push(
        `${fileName} (duplicado exacto de ${shaMap.get(hash)})`
      );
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
        throw new Error(
          `Invalid integer value "${values[i]}" in ${fileName} col ${i}`
        );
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
  const points: Array<{
    epoch: number;
    val: number;
    parts: ReturnType<typeof epochToColombiaParts>;
  }> = sortedEpochs.map((epoch) => ({
    epoch,
    val: pointMap.get(epoch)!,
    parts: epochToColombiaParts(epoch),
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

        const missingPts = Math.max(0, Math.round(diff / 10) - 1);
        let gapType: TelemetryGapRecord["type"] = "intraday_dropout";
        let explanation = `Hueco intradía de telemetría (${round1(diff / 60)} min sin muestras).`;

        if (diff >= 18000) {
          gapType = "overnight_schedule";
          scheduledOvernightBlackouts++;
          explanation =
            "Hueco nocturno recurrente sin muestras en la serie (~00:06 a ~06:11 COT).";
        } else if (diff >= 1800) {
          gapType = "missing_export_hour";
          unplannedTelemetryGaps++;
          missingActivePointsEstimate += missingPts;
          explanation =
            "Hueco intradía de 59m 40s sin muestras exportadas inmediatamente después de una caída anómala vespertina.";
        } else {
          unplannedTelemetryGaps++;
          missingActivePointsEstimate += missingPts;
        }

        gaps.push({
          id: `gap-${gaps.length + 1}`,
          fromEpoch: prev.epoch,
          toEpoch: curr.epoch,
          fromColombia: prev.parts.readable,
          toColombia: curr.parts.readable,
          date: prev.parts.date,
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

  // 2. Partition into 5-minute blocks and compute Leave-One-Day-Out (LODO) Same-Day-Type Baseline
  // B_LODO(date, slot5m) = median of { mean(otherDate, slot5m) | otherDate != date && isWeekend(otherDate) == isWeekend(date) }
  interface Block5mAccum {
    bEpoch: number;
    parts: ReturnType<typeof epochToColombiaParts>;
    pts: Array<{
      epoch: number;
      val: number;
      parts: ReturnType<typeof epochToColombiaParts>;
    }>;
  }

  const block5mMap = new Map<number, Block5mAccum>();
  const map1h = new Map<number, number[]>();
  const mapDaily = new Map<
    string,
    Array<{
      epoch: number;
      val: number;
      parts: ReturnType<typeof epochToColombiaParts>;
    }>
  >();

  for (const pt of points) {
    const b5 = Math.floor(pt.epoch / 300) * 300;
    let acc = block5mMap.get(b5);
    if (!acc) {
      acc = { bEpoch: b5, parts: epochToColombiaParts(b5), pts: [] };
      block5mMap.set(b5, acc);
    }
    acc.pts.push(pt);

    const b1h = Math.floor(pt.epoch / 3600) * 3600;
    let a1h = map1h.get(b1h);
    if (!a1h) {
      a1h = [];
      map1h.set(b1h, a1h);
    }
    a1h.push(pt.val);

    let dArr = mapDaily.get(pt.parts.date);
    if (!dArr) {
      dArr = [];
      mapDaily.set(pt.parts.date, dArr);
    }
    dArr.push(pt);
  }

  // Build (date -> { isWeekend, slotMeans: Map<slot5m, number> })
  const daySlotMeans = new Map<
    string,
    { isWeekend: boolean; slotMeans: Map<number, number> }
  >();

  for (const acc of block5mMap.values()) {
    const meanVal = Math.round(
      acc.pts.reduce((s, p) => s + p.val, 0) / acc.pts.length
    );
    let entry = daySlotMeans.get(acc.parts.date);
    if (!entry) {
      entry = { isWeekend: acc.parts.isWeekend, slotMeans: new Map() };
      daySlotMeans.set(acc.parts.date, entry);
    }
    entry.slotMeans.set(acc.parts.slot5m, meanVal);
  }

  // Helper: Leave-One-Day-Out Same-Day-Type baseline for (date, slot5m)
  function getLodoBaseline(
    date: string,
    isWeekend: boolean,
    slot5m: number
  ): { expected: number; peerDays: number } {
    const peers: number[] = [];
    for (const [otherDate, info] of daySlotMeans.entries()) {
      if (otherDate === date || info.isWeekend !== isWeekend) continue;
      const v = info.slotMeans.get(slot5m);
      if (v !== undefined) peers.push(v);
    }
    if (peers.length > 0) {
      return { expected: medianExact(peers), peerDays: peers.length };
    }
    // Fallback only if 0 same-type peers exist at a boundary second
    const anyPeers: number[] = [];
    for (const [otherDate, info] of daySlotMeans.entries()) {
      if (otherDate === date) continue;
      const v = info.slotMeans.get(slot5m);
      if (v !== undefined) anyPeers.push(v);
    }
    return { expected: medianExact(anyPeers), peerDays: anyPeers.length };
  }

  // General diurnal profile summary (baseline5m) across days for the Diurnal Profile chart
  const baseline5m: CleanAvailabilityDataset["baseline5m"] = [];
  for (let slot = 0; slot < 288; slot++) {
    const dailyMeans: number[] = [];
    for (const info of daySlotMeans.values()) {
      const v = info.slotMeans.get(slot);
      if (v !== undefined) dailyMeans.push(v);
    }
    if (dailyMeans.length === 0) continue;
    dailyMeans.sort((a, b) => a - b);

    const totalMinutes = slot * 5;
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const mm = String(totalMinutes % 60).padStart(2, "0");
    const label = `${hh}:${mm}`;

    const med = quantile(dailyMeans, 0.5);
    const p25 = quantile(dailyMeans, 0.25);
    const p75 = quantile(dailyMeans, 0.75);
    const mean = Math.round(
      dailyMeans.reduce((a, b) => a + b, 0) / dailyMeans.length
    );
    baseline5m.push([slot, label, med, p25, p75, mean, dailyMeans.length]);
  }

  // 3. Build 5-minute and 1-hour precomputed rollups using LODO Same-Day-Type baseline!
  interface EnrichedBlock5m {
    bEpoch: number;
    date: string;
    dayOfWeek: string;
    isWeekend: boolean;
    slot5m: number;
    minutesOfDay: number;
    hhmm: string;
    minV: number;
    maxV: number;
    avgV: number;
    count: number;
    expected: number;
    peerDays: number;
    availPct: number;
    drop5mPct: number;
    dropMin10sPct: number;
    pts: Block5mAccum["pts"];
  }

  const sorted5mEpochs = Array.from(block5mMap.keys()).sort((a, b) => a - b);
  const enrichedBlocks: EnrichedBlock5m[] = [];
  const rollup5m: CleanAvailabilityDataset["rollup5m"] = [];

  for (const bEpoch of sorted5mEpochs) {
    const acc = block5mMap.get(bEpoch)!;
    let minV = acc.pts[0].val;
    let maxV = acc.pts[0].val;
    let sum = 0;
    for (const p of acc.pts) {
      if (p.val < minV) minV = p.val;
      if (p.val > maxV) maxV = p.val;
      sum += p.val;
    }
    const avgV = Math.round(sum / acc.pts.length);
    const { expected, peerDays } = getLodoBaseline(
      acc.parts.date,
      acc.parts.isWeekend,
      acc.parts.slot5m
    );
    const availPct =
      expected > 0 ? round1(Math.min(100, (avgV / expected) * 100)) : 100;
    const drop5mPct =
      expected > 0 ? ((expected - avgV) / expected) * 100 : 0;
    const dropMin10sPct =
      expected > 0 ? ((expected - minV) / expected) * 100 : 0;

    rollup5m.push([
      bEpoch,
      minV,
      maxV,
      avgV,
      acc.pts.length,
      expected,
      availPct,
    ]);

    enrichedBlocks.push({
      bEpoch,
      date: acc.parts.date,
      dayOfWeek: acc.parts.dayOfWeek,
      isWeekend: acc.parts.isWeekend,
      slot5m: acc.parts.slot5m,
      minutesOfDay: acc.parts.minutesOfDay,
      hhmm: acc.parts.hhmm,
      minV,
      maxV,
      avgV,
      count: acc.pts.length,
      expected,
      peerDays,
      availPct,
      drop5mPct,
      dropMin10sPct,
      pts: acc.pts,
    });
  }

  const rollup1h: CleanAvailabilityDataset["rollup1h"] = Array.from(
    map1h.entries()
  )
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
      const hp = epochToColombiaParts(hourEpoch);
      const baseSlot = hp.hours * 12;
      const lodoMedians: number[] = [];
      for (let s = baseSlot; s < baseSlot + 12; s++) {
        const { expected } = getLodoBaseline(hp.date, hp.isWeekend, s);
        if (expected > 0) lodoMedians.push(expected);
      }
      const expected =
        lodoMedians.length > 0
          ? Math.round(
              lodoMedians.reduce((a, b) => a + b, 0) / lodoMedians.length
            )
          : 0;
      const availPct =
        expected > 0 ? round1(Math.min(100, (avg / expected) * 100)) : 100;
      return [hourEpoch, minV, maxV, avg, vals.length, expected, availPct];
    });

  // 4. Incident / Anomalous Drop Detection on 5-Minute LODO Blocks (with Exact 10s Trough Lookup)
  // Active operational window: 08:00 (480m) to 22:35 (1355m) COT where LODO expected >= 200,000.
  // Flag 5m block when 5m average is >= 15% below LODO baseline (or sharp intra-block 10s plunge >= 25% & 5m drop >= 10%).
  const flaggedBlocks = enrichedBlocks.filter(
    (b) =>
      b.minutesOfDay >= 480 &&
      b.minutesOfDay <= 1355 &&
      b.expected >= 200000 &&
      (b.drop5mPct >= 15 || (b.dropMin10sPct >= 25 && b.drop5mPct >= 10))
  );

  // Cluster contiguous or near-contiguous degraded 5m blocks on the same calendar date
  // Merging gaps <= 35 minutes (2100s) prevents long day-wide degradations (like Mon 2026-02-02)
  // from fragmenting when a single 5m block hovers slightly above -15%.
  const blockClusters: EnrichedBlock5m[][] = [];
  for (const fb of flaggedBlocks) {
    const lastCluster = blockClusters[blockClusters.length - 1];
    if (
      lastCluster &&
      lastCluster[lastCluster.length - 1].date === fb.date &&
      fb.bEpoch - lastCluster[lastCluster.length - 1].bEpoch <= 2100
    ) {
      lastCluster.push(fb);
    } else {
      blockClusters.push([fb]);
    }
  }

  const incidents: AvailabilityIncidentRecord[] = [];
  for (const cluster of blockClusters) {
    const maxDrop5m = Math.max(...cluster.map((c) => c.drop5mPct));
    const maxDrop10s = Math.max(...cluster.map((c) => c.dropMin10sPct));

    // Require at least 2 blocks (10 min) unless there is a sharp >= 25% intra-block 10s drop,
    // and peak 5m drop >= 18% (or 10s drop >= 25%).
    if (cluster.length < 2 && maxDrop10s < 25) continue;
    if (maxDrop5m < 18 && maxDrop10s < 25) continue;

    const firstBlock = cluster[0];
    const lastBlock = cluster[cluster.length - 1];

    // Collect all 10-second observations across [firstBlock.bEpoch .. lastBlock.bEpoch + 290] on the same date
    const startEpoch = firstBlock.pts[0].epoch;
    const endEpoch = lastBlock.pts[lastBlock.pts.length - 1].epoch;
    const durationSec = endEpoch - startEpoch + 10;

    const windowPts = points.filter(
      (p) => p.epoch >= startEpoch && p.epoch <= endEpoch
    );
    if (windowPts.length === 0) continue;

    // Exact 10-second minimum metric value inside the incident window
    let troughPt = windowPts[0];
    for (const wp of windowPts) {
      if (wp.val < troughPt.val) troughPt = wp;
    }

    // Pre-incident peak in the 25 minutes preceding startEpoch (or within early incident)
    const preWindowPts = points.filter(
      (p) =>
        p.parts.date === firstBlock.date &&
        p.epoch >= startEpoch - 1500 &&
        p.epoch <= troughPt.epoch
    );
    let prePeak = troughPt.val;
    for (const pp of preWindowPts) {
      if (pp.val > prePeak) prePeak = pp.val;
    }

    const troughLodo = getLodoBaseline(
      troughPt.parts.date,
      troughPt.parts.isWeekend,
      troughPt.parts.slot5m
    );
    const expectedAtTrough = troughLodo.expected;
    const peerDaysUsed = Math.min(...cluster.map((c) => c.peerDays));
    const lowBaselineConfidence = peerDaysUsed < 4;

    const maxDropVsPrePeakPct =
      prePeak > 0 ? ((prePeak - troughPt.val) / prePeak) * 100 : 0;

    const sumAvail5m = cluster.reduce((acc, c) => acc + c.availPct, 0);
    const avgAvailPct = round1(sumAvail5m / cluster.length);

    let severity: IncidentSeverity = "moderate";
    if (maxDrop5m >= 40 || maxDrop10s >= 50) {
      severity = "critical";
    } else if (
      maxDrop5m >= 25 ||
      maxDrop10s >= 30 ||
      (durationSec >= 3600 && maxDrop5m >= 20)
    ) {
      severity = "major";
    }

    // Check if followed immediately by an intraday missing export gap (e.g., 2026-02-08 19:00)
    const endIdxInPoints = points.findIndex((p) => p.epoch === endEpoch);
    const nextPt =
      endIdxInPoints >= 0 ? points[endIdxInPoints + 1] : undefined;
    const followedByGap = nextPt ? nextPt.epoch - endEpoch > 60 : false;
    const recovered = !followedByGap;

    const lostMetricValue = Math.max(0, expectedAtTrough - troughPt.val);

    const notesParts: string[] = [];
    if (durationSec >= 7200) {
      notesParts.push(
        `Caída anómala prolongada durante ${round1(durationSec / 3600)} h (bloques de 5 min hasta -${round1(maxDrop5m)}% frente a la mediana de otros ${peerDaysUsed} días del mismo tipo)`
      );
    } else {
      notesParts.push(
        `Caída anómala de hasta -${round1(maxDrop5m)}% en bloques de 5 min (mínimo de la métrica: ${troughPt.val.toLocaleString("en-US")} a las ${troughPt.parts.time} COT)`
      );
    }
    if (lowBaselineConfidence) {
      notesParts.push(
        `Advertencia estadística: la línea base de fin de semana tiene muy pocos días comparables (${peerDaysUsed} otros días)`
      );
    }
    if (followedByGap) {
      notesParts.push(
        "Seguido inmediatamente por hueco intradía sin exportación de 59m 40s (19:00:00 a 19:59:40 COT)"
      );
    }

    incidents.push({
      id: `inc-${incidents.length + 1}`,
      date: firstBlock.date,
      dayOfWeek: firstBlock.dayOfWeek,
      isWeekend: firstBlock.isWeekend,
      peerDaysUsed,
      lowBaselineConfidence,
      startEpoch,
      endEpoch,
      troughEpoch: troughPt.epoch,
      startColombia: epochToColombiaParts(startEpoch).readable,
      endColombia: epochToColombiaParts(endEpoch).readable,
      troughColombia: troughPt.parts.readable,
      durationMinutes: round1(durationSec / 60),
      severity,
      preIncidentPeak: prePeak,
      troughVisibleStores: troughPt.val,
      expectedBaselineAtTrough: expectedAtTrough,
      estimatedLostStoresAtTrough: lostMetricValue,
      maxDropVsBaselinePct: round1(Math.max(0, maxDrop5m)),
      maxDrop10sPct: round1(Math.max(0, maxDrop10s)),
      maxDropVsPrePeakPct: round1(Math.max(0, maxDropVsPrePeakPct)),
      avgAvailabilityDuringIncidentPct: avgAvailPct,
      recovered,
      notes: notesParts.join(". ") + ".",
    });
  }

  // 5. Compute Daily Summary Records (Feb 01 .. Feb 11) using LODO baseline
  const dates = Array.from(mapDaily.keys()).sort();
  const daily: DailySummaryRecord[] = dates.map((date) => {
    const dayPts = mapDaily.get(date)!;
    const first = dayPts[0];
    const last = dayPts[dayPts.length - 1];
    const isPartialDay = last.parts.hours < 23;

    let expectedObs = 6452;
    if (date === "2026-02-01") {
      expectedObs = 6412;
    } else if (isPartialDay) {
      expectedObs = 3213;
    }

    const vals = dayPts.map((p) => p.val);
    const sortedVals = [...vals].sort((a, b) => a - b);
    const sum = vals.reduce((a, b) => a + b, 0);

    let peakPt = dayPts[0];
    for (const p of dayPts) {
      if (p.val > peakPt.val) peakPt = p;
    }

    // Active commercial window (08:20 to 22:30 COT) evaluated on 5-minute LODO blocks
    const dayBlocks = enrichedBlocks.filter(
      (b) =>
        b.date === date &&
        b.minutesOfDay >= 500 &&
        b.minutesOfDay <= 1350 &&
        b.expected >= 200000
    );

    const activePts = dayPts.filter(
      (p) => p.parts.minutesOfDay >= 500 && p.parts.minutesOfDay <= 1350
    );
    let minActivePt = activePts[0] ?? dayPts[0];
    for (const p of activePts) {
      if (p.val < minActivePt.val) minActivePt = p;
    }

    let relAvailSum = 0;
    let slaCompliantCount = 0;
    let worstDropPct = 0;
    let peerDaysSample = first.parts.isWeekend ? 2 : 7;

    for (const b of dayBlocks) {
      peerDaysSample = b.peerDays;
      const ratioPct = b.expected > 0 ? (b.avgV / b.expected) * 100 : 100;
      relAvailSum += Math.min(100, ratioPct);
      if (ratioPct >= 85) slaCompliantCount++;
      if (b.drop5mPct > worstDropPct) worstDropPct = b.drop5mPct;
    }

    const dayIncidents = incidents.filter((inc) => inc.date === date);

    return {
      date,
      dayOfWeek: first.parts.dayOfWeek,
      isWeekend: first.parts.isWeekend,
      isPartialDay,
      partialDayNote: isPartialDay
        ? `Día parcial (datos hasta las ${last.parts.time} COT); no comparar su promedio bruto con días completos.`
        : null,
      peerDaysCount: peerDaysSample,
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
        dayBlocks.length > 0 ? round1(relAvailSum / dayBlocks.length) : 100,
      slaCompliancePct:
        dayBlocks.length > 0
          ? round1((slaCompliantCount / dayBlocks.length) * 100)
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
  console.log(`🚨 Detected ${incidents.length} incidents (LODO 5m baseline):`);
  for (const inc of incidents) {
    console.log(
      `   - [${inc.severity.toUpperCase()}] ${inc.id}: ${inc.startColombia} -> ${inc.endColombia} (${inc.durationMinutes}m) | 5mDrop: -${inc.maxDropVsBaselinePct}% | 10sDrop: -${inc.maxDrop10sPct}% | Trough: ${inc.troughVisibleStores.toLocaleString("en-US")} @ ${inc.troughColombia} | peers=${inc.peerDaysUsed}`
    );
  }
}

main();

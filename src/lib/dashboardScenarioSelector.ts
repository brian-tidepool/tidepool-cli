import * as cbgPayload from "./cbgPayload.js";
import { authenticateAndUploadData, UploadDataSet, UploadPostDataPayload } from "./authAndUploader.js";
import * as utils from "./Utils.js";
import * as addTag from "./addTag.js";
import * as uploadToCustodial from "./uploadToCustodial.js";
import * as createPatient from "./createPatient.js";
import { off } from "process";
import { Credentials } from "./credentials.js";
import { time } from "console";

// Define the key-value pair structure
interface TirDataBasic {
  cbgValues: number[];
  cgmUse: number;
  tirPercent: number;
}

interface TirData2 {
  cbgValues: number[];
  cgmUse: number;
  tirPercent1: number;
  tirPercent2: number;
}

interface TirData3 {
  cbgValues: number[];
  cgmUse: number;
  cbgCounts: number[];
}

// Like TirData3, but cbgCounts is specified per day: one subarray per day, each
// indexed by cbgValues. The number of days is cbgCounts.length, so the scenario
// works for any period length.
interface TirData4 {
  cbgValues: number[];
  cgmUse: number;
  cbgCounts: number[][];
}

type TirData = TirDataBasic | TirData2 | TirData3 | TirData4;

interface TirLookupEntry {
  period1: TirData;
  period2: TirData;
}

const tirLookup: Record<string, TirLookupEntry> = {
  "Time below 3.0 mmol/L > 1%": {
    period1: { cbgValues: [2.9, 3], cgmUse: 69, tirPercent: 5 },
    period2: { cbgValues: [2.9, 3], cgmUse: 69, tirPercent: 5 },
  },
  "Time below 3.9 mmol/L > 4%": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 70, tirPercent: 5 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 70, tirPercent: 5 },
  },
  "Drop in Time in Range > 15%": {
    period1: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 25 },
  },
  "Rise in Time in Range > 15%": {
    period1: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 25 },
    period2: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 1 },
  },
  "Time in Range < 70%": {
    period1: { cbgValues: [10.0, 10.1], cgmUse: 80, tirPercent: 69 },
    period2: { cbgValues: [10.0, 10.1], cgmUse: 80, tirPercent: 69 },
  },
  "CGM Wear Time < 70%": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 69, tirPercent: 1 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 69, tirPercent: 1 },
  },
  "CGM Wear Time < 60%": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 59, tirPercent: 1 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 59, tirPercent: 1 },
  },
  "Meeting Targets": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 75, tirPercent: 1 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 75, tirPercent: 1 },
  },
  "Drop in Time in Very Low > 15%": {
    period1: { cbgValues: [10.1, 2.9], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [10.1, 2.9], cgmUse: 80, tirPercent: 25 },
  },
  "Rise in Time in Very Low > 15%": {
    period1: { cbgValues: [10.1, 2.9], cgmUse: 80, tirPercent: 25 },
    period2: { cbgValues: [10.1, 2.9], cgmUse: 80, tirPercent: 1 },
  },
  "Drop in Time in Low > 15%": {
    period1: { cbgValues: [10.1, 3.8], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [10.1, 3.8], cgmUse: 80, tirPercent: 25 },
  },
  "Rise in Time in Low > 15%": {
    period1: { cbgValues: [10.1, 3.8], cgmUse: 80, tirPercent: 25 },
    period2: { cbgValues: [10.1, 3.8], cgmUse: 80, tirPercent: 1 },
  },
  "Drop in Time in High > 15%": {
    period1: { cbgValues: [2.9, 10.1], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [2.9, 10.1], cgmUse: 80, tirPercent: 25 },
  },
  "Rise in Time in High > 15%": {
    period1: { cbgValues: [2.9, 10.1], cgmUse: 80, tirPercent: 25 },
    period2: { cbgValues: [2.9, 10.1], cgmUse: 80, tirPercent: 1 },
  },
  "Drop in Time in Very High > 15%": {
    period1: { cbgValues: [10.1, 14.0], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [10.1, 14.0], cgmUse: 80, tirPercent: 25 },
  },
  "Rise in Time in Very High > 15%": {
    period1: { cbgValues: [10.1, 14.0], cgmUse: 80, tirPercent: 25 },
    period2: { cbgValues: [10.1, 14.0], cgmUse: 80, tirPercent: 1 },
  },
  "Very Low > 1% Time below 3.0 mmol/L": {
    period1: { cbgValues: [2.9, 3], cgmUse: 69, tirPercent: 5 },
    period2: { cbgValues: [2.9, 3], cgmUse: 69, tirPercent: 5 },
  },
  "Low > 4% Time below 3.9 mmol/L": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 70, tirPercent: 5 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 70, tirPercent: 5 },
  },
  "Highest > 1% Time above 19.4 mmol/L": {
    period1: { cbgValues: [10.0, 19.5], cgmUse: 69, tirPercent: 98 },
    period2: { cbgValues: [10.0, 19.5], cgmUse: 69, tirPercent: 98 },
  },
  "Very High > 5% Time above 13.9 mmol/L": {
    period1: { cbgValues: [10.0, 14.0], cgmUse: 69, tirPercent: 94 },
    period2: { cbgValues: [10.0, 14.0], cgmUse: 69, tirPercent: 94 },
  },
  "High > 25% Time above 10.0 mmol/L": {
    period1: { cbgValues: [10.0, 10.1], cgmUse: 69, tirPercent: 70 },
    period2: { cbgValues: [10.0, 10.1], cgmUse: 69, tirPercent: 70 },
  },
  "High > 25% Time above 10.0 mmol/L 2": {
    period1: { cbgValues: [14.0, 10.1, 10.0], cgmUse: 69, tirPercent1: 4, tirPercent2: 22 },
    period2: { cbgValues: [14.0, 10.1, 10.0], cgmUse: 69, tirPercent1: 4, tirPercent2: 22 },
  },
  "exact101_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [85, 81, 72, 25,25] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [85, 81, 72, 25,25] },
  },
  "exact99_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [ 73, 73, 72, 35,35] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [ 73, 73, 72, 35,35] },
  },
  "exact101a_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [157, 81, 25, 0, 25] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [157, 81, 25, 0,25] },
  },
  "verylow2_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [6, 0, 282, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [6, 0, 282, 0, 0] },
  },
  "verylow4_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [12, 0, 276, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [12, 0, 276, 0, 0] },
  },
  "verylow3_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [9, 0, 279, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [9, 0, 279, 0, 0] },
  },
   "low5_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 14, 273, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 14, 273, 0, 0] },
  },
    "low7_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 20, 267, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 20, 267, 0, 0] },
  },
     "low6_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 17, 270, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [1, 17, 270, 0, 0] },
  },
    "drop20_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 288, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 231, 57, 0] },
  },
    "drop15_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 288, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 243, 45, 0] },
  },
  // Per-day (TirData4) 14-day scenarios, uploaded by createPerDayDashboardOffset.
  // Each key is named "2.9-<a>_3.1-<b>", where <a> is the percentage of readings in the
  // 2.9 bucket and <b> is the TOTAL below-range percentage (2.9 bucket + 3.1 bucket).
  // So the 3.1 bucket itself holds (<b> - <a>) percent. cbgCounts has one subarray per
  // day, each indexed by cbgValues and summing to 288 (5-min intervals); over 14 days
  // that is 4032 readings total, so the totals approximate the named percentages.
  "2.9-0.4_3.1-3.2": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 9, 277, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 9, 277, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
      ],
    },
  },
  "2.9-0.6_3.1-3.5": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 9, 277, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [2, 8, 278, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
        [1, 8, 279, 0, 0],
      ],
    },
  },
  "2.9-1_3.1-5.2": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [3, 13, 272, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [2, 12, 274, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [3, 13, 272, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [3, 12, 273, 0, 0],
        [2, 12, 274, 0, 0],
      ],
    },
  },
  "2.9-1.4_3.1-6.1": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [5, 14, 269, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [5, 14, 269, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 14, 270, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
        [4, 13, 271, 0, 0],
      ],
    },
  },
  "2.9-0_3.1-4": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 12, 276, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
        [0, 11, 277, 0, 0],
      ],
    },
  },
  "2.9-0.3_3.1-4.6": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [0, 12, 276, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 13, 274, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [1, 12, 275, 0, 0],
        [0, 12, 276, 0, 0],
      ],
    },
  },
  "2.9-0.5_3.1-3.9": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 9, 278, 0, 0],
        [1, 9, 278, 0, 0],
        [1, 9, 278, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [2, 10, 276, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 10, 277, 0, 0],
        [1, 9, 278, 0, 0],
        [1, 9, 278, 0, 0],
        [1, 9, 278, 0, 0],
      ],
    },
  },
  "2.9-0.51_3.1-4.01": {
    period1: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 9, 269, 0, 0],
        [1, 9, 269, 0, 0],
        [1, 9, 269, 0, 0],
      ],
    },
    period2: {
      cbgValues: [2.9, 3.1, 4, 10.2, 14],
      cgmUse: 100,
      cbgCounts: [
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [2, 10, 267, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 10, 268, 0, 0],
        [1, 9, 269, 0, 0],
        [1, 9, 269, 0, 0],
        [1, 9, 269, 0, 0],
      ],
    },
  },
     "drop17_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 288, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 239, 49, 0] },
  },
    "high30_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 202, 86, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 202, 86, 0] },
  },
    "high26_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 213, 75, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 213, 75, 0] },
  },
     "high28_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 207,81, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 207, 81, 0] },
  },
    "veryhigh8_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 265, 0, 23] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 265, 0, 23] },
  },
    "veryhigh6_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 271, 0, 17] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 271, 0, 17] },
  },
     "veryhigh7_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 268,0, 20] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 268,0, 20] },
  },
  
    "cgm60_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 172, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 172, 0, 0] },
  },
    "cgm20_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 57, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 57, 0, 0] },
  },
     "cgm40_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 115,0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 115,0, 0] },
  },
   
    "meetingtargets100_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 288, 0, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 288, 0, 0] },
  },
    "meetingtargets90_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 259, 29, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 259, 29, 0] },
  },
     "meetingtargets95_3": {
    period1: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 274,14, 0] },
    period2: { cbgValues: [2.9, 3.1, 4, 10.2, 14], cgmUse: 10.0, cbgCounts: [0, 0, 274,14, 0] },
  },
  "Large Drop in Time in Range > 15%": {
    period1: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 1 },
    period2: { cbgValues: [10.1, 3.9], cgmUse: 80, tirPercent: 20 },
  },
  "Low Time in Range < 70%": {
    period1: { cbgValues: [10.0, 10.1], cgmUse: 80, tirPercent: 69 },
    period2: { cbgValues: [10.0, 10.1], cgmUse: 80, tirPercent: 69 },
  },
  "Low CGM Wear Time < 70%": {
    period1: { cbgValues: [3.8, 3.9], cgmUse: 69, tirPercent: 1 },
    period2: { cbgValues: [3.8, 3.9], cgmUse: 69, tirPercent: 1 },
  },
};

const smbgLookup: Record<string, number[][]> = {
  "1 reading per day, average 2.9 mmol/l": [
    [2.9, 1],
    [2.9, 1],
  ],
  "5 reading per day, average 3.8 mmol/l ": [
    [3.8, 5],
    [3.8, 5],
  ],
  "10 readings per day, average 3.9 mmol/l": [
    [3.9, 10],
    [3.9, 10],
  ],
  "15 readings per day, average 10.1 mmol/l": [
    [10.1, 15],
    [10.1, 15],
  ],
  "100 readings per day, average 14.0 mmol/l": [
    [14.0, 100],
    [14.0, 100],
  ],
  "200 readings per day, average 19.5 mmol/l": [
    [19.5, 200],
    [19.5, 200],
  ],
};

const smbgLowAndHighLookup: Record<string, number[][]> = {
  "1 low, 1 high": [
    [1, 1],
    [1, 1],
  ],
  "5 low, 0 high": [
    [5, 0],
    [5, 0],
  ],
  "0 low, 10 high": [
    [0, 10],
    [0, 10],
  ],
  "15 low, 15 high": [
    [15, 15],
    [15, 15],
  ],
  "100 low, 100 high": [
    [100, 100],
    [100, 100],
  ],
  "0 low, 0 high": [
    [0, 0],
    [0, 0],
  ],
};

const tirLookup2: Record<string, TirLookupEntry> = {
  Low: {
    period1: { cbgValues: [2.9, 2.9], cgmUse: 100, tirPercent: 100 },
    period2: { cbgValues: [2.9, 2.9], cgmUse: 100, tirPercent: 100 },
  },
  High: {
    period1: { cbgValues: [10.1, 10.1], cgmUse: 100, tirPercent: 100 },
    period2: { cbgValues: [10.1, 10.1], cgmUse: 100, tirPercent: 100 },
  },
};

export async function createDashboard(
  tirCounts: Record<string, number>,
  periodLength: number,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      let payload = {
        password: "tidepool",
        birthDate: "2000-01-01",
        fullName: `${key}  ${counter}`,
        tags: [],
        connectDexcom: false,
      };
      let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
      counter++;
      if (patientId) {
        patientIds.push(patientId);
      }
    }
  }

  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);
  let patientCounter = 0;
  const end = new Date(Date.now());
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      console.log("patientId", patientIds[patientCounter]);

      await uploadToCustodial.uploadToCustodial(
        start1,
        end1,
        clinicId,
        tirLookup[key].period1.cbgValues,
        tirLookup[key].period1.cgmUse,
        (tirLookup[key].period1 as TirDataBasic).tirPercent,
        patientIds[patientCounter],
        creds
      );
      await uploadToCustodial.uploadToCustodial(
        start2,
        end2,
        clinicId,
        tirLookup[key].period2.cbgValues,
        tirLookup[key].period2.cgmUse,
        (tirLookup[key].period2 as TirDataBasic).tirPercent,
        patientIds[patientCounter],
        creds
      );
      patientCounter++;
    }
  }
}

export async function createMedtronicDashboard(tirCounts: number, clinicId: string, tagId: string, creds: Credentials) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (let i = 0; i < tirCounts; i++) {
    let payload = {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: `Medtronic  ${i}`,
      tags: [],
      connectDexcom: false,
    };
    let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
    counter++;
    if (patientId) {
      patientIds.push(patientId);
    }
  }
  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);

  for (let i = 0; i < tirCounts; i++) {
    console.log("patientId", patientIds[i]);

    await uploadToCustodial.uploadMedtronicToCustodial(clinicId, patientIds[i], creds);
  }
}

export async function createDashboardOffset(
  tirCounts: Record<string, number>,
  periodLength: number,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      let payload = {
        password: "tidepool",
        birthDate: "2000-01-01",
        fullName: `${key}  ${counter}`,
        tags: [],
        connectDexcom: false,
      };
      let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
      counter++;
      if (patientId) {
        patientIds.push(patientId);
      }
    }
  }

  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);
  let patientCounter = 0;
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      console.log("patientId", patientIds[patientCounter]);
      console.log(end);
      console.log(end2);
      if (key.endsWith("2")) {
        await uploadToCustodial.uploadToCustodial2(
          start1,
          end1,
          clinicId,
          tirLookup[key].period1.cbgValues,
          tirLookup[key].period1.cgmUse,
          (tirLookup[key].period1 as TirData2).tirPercent1,
          (tirLookup[key].period1 as TirData2).tirPercent2,
          patientIds[patientCounter],
          creds
        );
        await uploadToCustodial.uploadToCustodial2(
          start2,
          end2,
          clinicId,
          tirLookup[key].period2.cbgValues,
          tirLookup[key].period2.cgmUse,
          (tirLookup[key].period2 as TirData2).tirPercent1,
          (tirLookup[key].period2 as TirData2).tirPercent2,
          patientIds[patientCounter],
          creds
        );
        patientCounter++;
      } else if (key.endsWith("3")) {
        await uploadToCustodial.uploadToCustodial3(
          start1,
          end1,
          clinicId,
          tirLookup[key].period1.cbgValues,
          tirLookup[key].period1.cgmUse,
          (tirLookup[key].period1 as TirData3).cbgCounts,
          patientIds[patientCounter],
          creds
        );
        await uploadToCustodial.uploadToCustodial3(
          start2,
          end2,
          clinicId,
          tirLookup[key].period2.cbgValues,
          tirLookup[key].period2.cgmUse,
          (tirLookup[key].period2 as TirData3).cbgCounts,
          patientIds[patientCounter],
          creds
        );
        patientCounter++;
      } else {
        await uploadToCustodial.uploadToCustodial(
          start1,
          end1,
          clinicId,
          tirLookup[key].period1.cbgValues,
          tirLookup[key].period1.cgmUse,
          (tirLookup[key].period1 as TirDataBasic).tirPercent,
          patientIds[patientCounter],
          creds
        );
        await uploadToCustodial.uploadToCustodial(
          start2,
          end2,
          clinicId,
          tirLookup[key].period2.cbgValues,
          tirLookup[key].period2.cgmUse,
          (tirLookup[key].period2 as TirDataBasic).tirPercent,
          patientIds[patientCounter],
          creds
        );
        patientCounter++;
      }
    }
  }
}

/**
 * Like {@link createDashboardOffset}, but for the per-day scenarios (e.g. "drop15_14_3")
 * whose entries use {@link TirData4} — cbgCounts is a 2D array with one subarray per day.
 * Each period's length is derived from its own cbgCounts.length, so this uploads any
 * number of days. period1 sits immediately before period2 on the timeline.
 */
export async function createPerDayDashboardOffset(
  tirCounts: Record<string, number>,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  // Build the (key, fullName) plan up front so each created patient id stays attached to its own
  // scenario even if a create call fails (no index drift between creation and upload).
  const seedPatients: SeedPatient[] = [];
  let counter = 0;
  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      const period1 = tirLookup[key].period1 as TirData4;
      const period2 = tirLookup[key].period2 as TirData4;
      seedPatients.push({
        fullName: `${key}  ${counter}`,
        cbgValues: period2.cbgValues,
        daysPeriod1: period1.cbgCounts,
        daysPeriod2: period2.cbgCounts,
        // These scenarios define both periods (period1 immediately before period2), so upload both.
        needsBothPeriods: true,
      });
      counter++;
    }
  }

  console.log(`Creating ${seedPatients.length} per-day patients`);
  const patientIds: string[] = [];
  const createdIds = await createAndTagPatients(seedPatients.map((sp) => sp.fullName), clinicId, tagId, creds);
  seedPatients.forEach((sp, i) => (sp.patientId = createdIds[i]));
  patientIds.push(...createdIds);

  // Anchor the end of period2 at UTC midnight (as createSMBGDashboardOffset does) so every
  // uploaded day is a whole UTC day. Without this the end is an arbitrary wall-clock time,
  // making the first/last days partial; the dashboard buckets by UTC day, so those partial
  // days make the day-bucketed percentages wobble around category thresholds and the same
  // scenario can land in different dashboard sections from one run to the next. Computed
  // once here so every patient shares the exact same (midnight-aligned) day boundaries.
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  // Parallel pool + per-patient ingestion confirmation (re-upload if qa2 dropped older records),
  // shared with the sort-order / rounding seeders.
  const pollToken = await sortOrderLogin(creds);
  if (!pollToken) console.log("Could not obtain a poll token; seeding WITHOUT ingestion verification");

  await seedRunPool(seedPatients, SORT_ORDER_UPLOAD_CONCURRENCY, (p) =>
    seedUploadAndConfirm(p, end, clinicId, creds, pollToken)
  );
}

// ===========================================================================
// Sort-order ("force-rank") scenarios — used by playwright-dashboard-tests
// dashboards15 (PROD-300 "force-ranked categories" / WEB-4460 "TIDE V1.5").
//
// WHY: every TIDE dashboard section force-ranks the patients inside it by a
// section-specific metric (e.g. "Low CGM Wear Time < 70%" ranks by CGM wear
// time; "Very Low" ranks by % time below 3.0). To test that ordering we need
// several DISTINCT patients in the same section whose metric differs. When a
// section is given a count > 1, createSortOrderDashboardOffset spreads that
// many patients evenly across the section's sort metric (count == 1 just makes
// the single most-severe patient).
//
// HOW: each patient is whole-UTC-day per-day CGM data (same mechanism as
// createPerDayDashboardOffset) over two adjacent 14-day periods, so placement
// and ordering are deterministic. View at the dashboard's 14-day period.
//
// cbgValues buckets shared by every sort-order patient:
//   idx 0: 2.9  -> < 3.0 mmol/L      (Very Low)
//   idx 1: 3.1  -> 3.0-3.9 mmol/L    (Low band: below 3.9 but not very low)
//   idx 2: 4.0  -> in range (low)
//   idx 3: 7.0  -> in range (high)
//   idx 4: 10.2 -> 10.0-13.9 mmol/L  (High)
//   idx 5: 14.0 -> >= 13.9 mmol/L     (Very High)
// (The "Highest > 19.4" section is intentionally not covered here.)
// ===========================================================================
const SORT_ORDER_CBG_VALUES = [2.9, 3.1, 4.0, 7.0, 10.2, 14.0];
const SORT_ORDER_READINGS_PER_DAY = 288; // one reading / 5 min = 100% CGM wear time
const SORT_ORDER_DAYS = 14; // days per period
// Seed patients in a small parallel pool (faster) but keep each patient block-until-confirmed,
// so completeness — not raw speed — stays guaranteed. Tune the pool size to what qa2's ingestion
// can absorb without dropping records.
const SORT_ORDER_UPLOAD_CONCURRENCY = 5; // patients uploaded + verified in parallel
const SORT_ORDER_POLL_INTERVAL_MS = 5000; // wait between ingestion-completeness polls

interface SortOrderPatient {
  label: string; // encodes the sort-metric value; becomes part of the patient name
  cbgValues: number[];
  daysPeriod1: number[][]; // one sub-array per day, indexed by cbgValues
  daysPeriod2: number[][]; // identical to period1 except for the "drop" section
}

// rank 0 = most severe = expected FIRST in the section's force-ranked list.
type SortOrderGenerator = (rank: number, count: number) => SortOrderPatient;

// One day's bucket counts: place the given bucket counts, send the remainder to
// in-range bucket 2 (4.0 mmol/L) so the day totals `total` readings.
function sortOrderDay(counts: Record<number, number>, total = SORT_ORDER_READINGS_PER_DAY): number[] {
  const day = [0, 0, 0, 0, 0, 0];
  let used = 0;
  for (const idx of Object.keys(counts)) {
    const i = Number(idx);
    day[i] = counts[i];
    used += counts[i];
  }
  day[2] += Math.max(0, total - used);
  return day;
}
function sortOrderRepeat(day: number[]): number[][] {
  return Array.from({ length: SORT_ORDER_DAYS }, () => [...day]);
}
// Evenly spread a metric from `max` (rank 0) down to `min` (last rank), rounded to int.
function sortOrderLerp(max: number, min: number, rank: number, count: number): number {
  if (count <= 1) return Math.round(max);
  return Math.round(max - (max - min) * (rank / (count - 1)));
}

// Per-section generators, keyed by the dashboard section title. `slug` is the prefix
// used in each patient's name so a test can map a table row back to its rank.
const sortOrderLookup: Record<string, { slug: string; gen: SortOrderGenerator }> = {
  // Rank by % time below 3.0 mmol/L (bucket 0). Most time-very-low first. ~5.9% -> ~1.4% (all >= 1%).
  "Very Low > 1% Time below 3.0 mmol/L": {
    slug: "vl",
    gen: (rank, count) => {
      const c = sortOrderLerp(0.059 * 288, 0.014 * 288, rank, count);
      const day = sortOrderDay({ 0: c });
      return { label: `${((c / 288) * 100).toFixed(1)}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
  // Rank by % time below 3.9 mmol/L (bucket 1; bucket 0 = 0 so NOT very low). ~12.8% -> ~4.5% (all >= 4%).
  "Low > 4% Time below 3.9 mmol/L": {
    slug: "low",
    gen: (rank, count) => {
      const c = sortOrderLerp(0.128 * 288, 0.045 * 288, rank, count);
      const day = sortOrderDay({ 1: c });
      return { label: `${((c / 288) * 100).toFixed(1)}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
  // Rank by % time above 10.0 mmol/L (bucket 4 = 10.2, below 13.9 so NOT very high). ~60% -> ~27% (all >= 25%).
  "High > 25% Time above 10.0 mmol/L": {
    slug: "high",
    gen: (rank, count) => {
      const c = sortOrderLerp(0.6 * 288, 0.27 * 288, rank, count);
      const day = sortOrderDay({ 4: c });
      return { label: `${((c / 288) * 100).toFixed(0)}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
  // Rank by % time above 13.9 mmol/L (bucket 5 = 14.0). ~17% -> ~5.5% (stays < 25% so not High).
  "Very High > 5% Time above 13.9 mmol/L": {
    slug: "vhigh",
    gen: (rank, count) => {
      const c = sortOrderLerp(0.17 * 288, 0.055 * 288, rank, count);
      const day = sortOrderDay({ 5: c });
      return { label: `${((c / 288) * 100).toFixed(1)}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
  // Rank by CGM wear time. Fewer readings/day = lower wear = more severe = first. 40% -> 68% (all < 70%).
  "Low CGM Wear Time < 70%": {
    slug: "cgm",
    gen: (rank, count) => {
      const wear = sortOrderLerp(40, 68, rank, count); // percent wear; rank 0 = lowest wear
      const total = Math.round((wear / 100) * 288);
      const day = sortOrderDay({}, total); // all in range; fewer readings => lower wear time
      return { label: `${wear}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
  // Rank by magnitude of the Time-in-Range drop (period1 -> period2). Biggest drop first.
  // period1 = 100% in range; period2 moves `drop` percent to High (bucket 4). Drops are kept
  // 16-24%: > 15% so it is a "large drop", but < 25% High so the patient is not re-categorised
  // into the High section instead of Drop.
  "Large Drop in Time in Range > 15%": {
    slug: "drop",
    gen: (rank, count) => {
      // Spread in whole readings (not whole percents) so every rank gets a distinct drop even
      // for large counts: 24%..16% is only 9 distinct whole percents, which would tie at 13+
      // patients (e.g. the 14-per-category pagination scenario). For count <= 5 this yields the
      // same readings as rounding whole percents did.
      const d = sortOrderLerp(0.24 * 288, 0.16 * 288, rank, count);
      const dropPct = ((d / 288) * 100).toFixed(1);
      const day1 = sortOrderDay({});
      const day2 = sortOrderDay({ 4: d });
      return { label: `${dropPct}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day1), daysPeriod2: sortOrderRepeat(day2) };
    },
  },
  // Meeting Targets = the TARGET catch-all category (CGM wear >= 70%, not caught by any severe
  // category). The dashboard sorts it by timeInTargetPercent DESC, so rank 0 = HIGHEST TIR. We
  // vary TIR by moving a small, sub-25% slice of readings to High (bucket 4), which keeps the
  // patient in TARGET (not re-categorised as High) while giving each a distinct TIR to sort on.
  // TIR ranges ~100% (rank 0) down to ~84% (rank 4).
  "Meeting Targets": {
    slug: "mt",
    gen: (rank, count) => {
      const highPct = sortOrderLerp(0, 16, rank, count); // rank 0 = 0% high (100% TIR)
      const h = Math.round((highPct / 100) * 288);
      const day = sortOrderDay({ 4: h }); // out-of-range slice to High; remainder in range
      const tir = ((288 - h) / 288) * 100;
      return { label: `${tir.toFixed(0)}pct`, cbgValues: SORT_ORDER_CBG_VALUES, daysPeriod1: sortOrderRepeat(day), daysPeriod2: sortOrderRepeat(day) };
    },
  },
};

// --- Seeding reliability helpers (per-patient ingestion verification) ----------------------------
// qa2's dataservices ingestion drops older CBG records when many patients are seeded in rapid
// succession, leaving a patient whose summary is "settled" (not outdated) but computed on
// incomplete data — only the newest day(s) survive. We therefore verify, per patient, that the
// data actually landed (the summary's firstData reaches back the full window) and re-upload if not
// (re-upload dedupes existing points and fills the dropped days).
async function sortOrderLogin(creds: Credentials): Promise<string | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/auth/login`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${creds.userName}:${creds.password}`)}` },
    });
    return r.ok ? r.headers.get("X-Tidepool-Session-Token") : null;
  } catch {
    return null;
  }
}
async function sortOrderPatientSummary(
  creds: Credentials,
  clinicId: string,
  patientId: string,
  token: string
): Promise<{ firstData: Date | null; outdated: boolean; cgmPeriods: Record<string, any> } | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/v1/clinics/${clinicId}/patients/${patientId}`, {
      headers: { "X-Tidepool-Session-Token": token, Accept: "application/json" },
    });
    if (!r.ok) return null;
    const p: any = await r.json();
    const dates = p?.summary?.cgmStats?.dates;
    const cgmPeriods = p?.summary?.cgmStats?.periods ?? {};
    if (!dates) return null; // no summary computed yet -> treat as still calculating
    const firstData = dates.firstData ? new Date(dates.firstData) : null;
    // A summary pending (re)calculation after an upload is "outdated" until the worker finishes.
    // We must NOT re-upload while it is outdated (the data may just not be reflected yet); we only
    // re-upload once the summary has FINISHED calculating but is still incomplete (records dropped).
    const outdated =
      dates.hasOutdatedSince === true ||
      (Array.isArray(dates.outdatedReason) && dates.outdatedReason.length > 0);
    return { firstData, outdated, cgmPeriods };
  } catch {
    return null;
  }
}

// A patient ready to seed: its per-day data plus whether its PREVIOUS period must be uploaded too
// (only Drop-in-TIR needs the prior 14 days, for the current-vs-previous TIR delta).
interface SeedPatient {
  patientId?: string;
  fullName: string;
  cbgValues: number[];
  daysPeriod1: number[][]; // one sub-array per day, indexed by cbgValues
  daysPeriod2: number[][];
  needsBothPeriods: boolean;
  // Optional stricter readiness check: the summary period (e.g. "14d") must hold exactly `records`
  // CGM readings. For boundary cases one reading away from flipping, where a record dropped from the
  // middle of the window (which the firstData check can't see) would change the outcome.
  expectedCgmRecords?: { period: string; records: number };
}

// Upload + confirm ONE patient: upload its data, then poll its summary until the full history
// landed; re-upload that single patient if ingestion dropped older records. Each patient is
// self-contained so several can run in parallel (see seedRunPool).
async function seedUploadAndConfirm(
  p: SeedPatient,
  end: Date,
  clinicId: string,
  creds: Credentials,
  pollToken: string | null
): Promise<void> {
  if (!p.patientId) return;

  const uploadDays = p.needsBothPeriods ? [...p.daysPeriod1, ...p.daysPeriod2] : p.daysPeriod2;
  const totalDays = uploadDays.length;
  const end2 = new Date(end.getTime());
  const start1 = new Date(end2.getTime() - 1440 * totalDays * 60000);
  // "Complete" = the summary's firstData reaches the very first upload slot. cbgPayloadPerDay fills
  // each day from 00:00, so complete data always starts at start1; qa2 drops the OLDEST records, so a
  // later firstData means records were lost. (The earlier "(totalDays - 1) days back" rule let a
  // 1-day upload pass with only its last few readings.) Allow one 5-minute slot of slack.
  const completeBefore = start1.getTime() + 5 * 60000;

  const uploadOnce = () =>
    uploadToCustodial.uploadToCustodialPerDay(
      start1, end2, clinicId, p.cbgValues, 100, uploadDays, p.patientId!, creds
    );

  console.log(`uploading ${p.fullName} | ${p.patientId}`);
  await uploadOnce();
  if (!pollToken) return;

  // Poll the summary. Three outcomes each tick:
  //   - firstData reaches back the full window  -> complete, done.
  //   - summary still OUTDATED (recalculating)  -> wait (do NOT re-upload prematurely).
  //   - summary SETTLED but data still short     -> records were dropped, re-upload (bounded).
  const maxReuploads = 4;
  const maxPolls = 72; // safety cap (~6 min at the poll interval)
  let reuploads = 0;
  let complete = false;
  let pollsWithoutSummary = 0;
  for (let poll = 0; poll < maxPolls && !complete; poll++) {
    await utils.sleep(SORT_ORDER_POLL_INTERVAL_MS);
    const s = await sortOrderPatientSummary(creds, clinicId, p.patientId, pollToken);
    if (!s) {
      // No summary yet. Normally it appears within a minute; if it never does, the upload itself
      // was lost (seen on qa2: "Failed to create post"), so upload again rather than wait it out.
      if (++pollsWithoutSummary < SEED_NO_SUMMARY_REUPLOAD_POLLS || reuploads >= maxReuploads) continue;
      reuploads++;
      pollsWithoutSummary = 0;
      console.log(`  re-uploading ${p.fullName} (${reuploads}/${maxReuploads}) — no summary after the upload`);
      await uploadOnce();
      continue;
    }
    pollsWithoutSummary = 0;
    const exp = p.expectedCgmRecords;
    const gotRecords: number | undefined = exp ? s.cgmPeriods?.[exp.period]?.timeCGMUseRecords : undefined;
    // With an exact count, also wait until the summary is settled: a re-upload marks it outdated
    // again, and an outdated patient can be missing from the TIDE / Patient List queries for a while.
    const recordsOk = !exp || (gotRecords === exp.records && !s.outdated);
    if (s.firstData && s.firstData.getTime() <= completeBefore && recordsOk) {
      complete = true;
      break;
    }
    if (exp && !s.outdated && gotRecords !== undefined && gotRecords > exp.records) {
      // More records than uploaded: re-uploading can't fix that, so stop and report it.
      console.log(`  ⚠ ${p.fullName}: ${exp.period} has ${gotRecords} CGM records, expected ${exp.records}`);
      break;
    }
    if (s.outdated) continue; // still (re)calculating -> wait, don't re-upload
    if (reuploads >= maxReuploads) break;
    reuploads++;
    console.log(`  re-uploading ${p.fullName} (${reuploads}/${maxReuploads}) — summary settled but incomplete`);
    await uploadOnce();
  }
  console.log(complete ? `  ✓ ${p.fullName} data complete` : `  ⚠ ${p.fullName} STILL incomplete`);
  if (!complete) {
    // Fail the seeding rather than warn: verifying against missing or partial data gives misleading
    // results (seen: a setup passed with 4 patients holding no data at all).
    throw new Error(
      p.expectedCgmRecords
        ? `${p.fullName}: summary never reached exactly ${p.expectedCgmRecords.records} CGM records`
        : `${p.fullName}: CGM data still incomplete after ${reuploads} re-upload(s)`
    );
  }
}

// Run `worker` over `items` with a fixed-size parallel pool: each of `concurrency` workers pulls the
// next item until the list is drained. Used so several patients upload+confirm at once.
async function seedRunPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  // Every item runs even if another fails, so no upload is left running in the background; the
  // failures are then reported together.
  let nextIndex = 0;
  const errors: string[] = [];
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = nextIndex++;
      if (i >= items.length) break;
      try {
        await worker(items[i]);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  });
  await Promise.all(workers);
  if (errors.length) throw new Error(`Seeding failed for ${errors.length} patient(s):\n  ${errors.join("\n  ")}`);
}

const SEED_POOL_CONCURRENCY = 5;
// Patients created at once. Creating a patient is one API call with no data ingestion, so it doesn't
// add to the load that makes qa2 drop records.
const SEED_CREATE_CONCURRENCY = 5;

// Create the named clinic patients SEED_CREATE_CONCURRENCY at a time, then tag them all and wait for
// the tagging to finish. Returns their ids in the same order as `fullNames`. Throws if any creation or
// the tagging fails. (Replaced a one-at-a-time loop plus a fixed 20 s sleep that stood in for the
// tagging call, which was not awaited.)
async function createAndTagPatients(fullNames: string[], clinicId: string, tagId: string, creds: Credentials): Promise<string[]> {
  const ids: string[] = new Array(fullNames.length);
  await seedRunPool(
    fullNames.map((fullName, i) => ({ fullName, i })),
    SEED_CREATE_CONCURRENCY,
    async ({ fullName, i }) => {
      const payload = { password: "tidepool", birthDate: "2000-01-01", fullName, tags: [], connectDexcom: false };
      const id = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
      if (!id) throw new Error(`creating patient ${fullName} failed`);
      ids[i] = id;
    }
  );
  const status = await addTag.addTag(creds, clinicId, ids, tagId);
  if (status === null || status < 200 || status >= 300) {
    throw new Error(`tagging ${ids.length} patients failed (status ${status})`);
  }
  return ids;
}
// Polls (at SORT_ORDER_POLL_INTERVAL_MS, so ~2 min) with no summary at all before an upload is
// treated as lost and sent again.
const SEED_NO_SUMMARY_REUPLOAD_POLLS = 24;
// Largest SMBG readings/day that is still fully confirmed (with retries) by the low/high seeder.
const SMBG_PARTIAL_OK_PER_DAY = 100;

// BGM (SMBG) summary for one period: total records and whether a recalculation is pending.
async function bgmPeriodTotal(
  creds: Credentials,
  clinicId: string,
  patientId: string,
  token: string,
  periodKey: string
): Promise<{ total: number | null; outdated: boolean } | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/v1/clinics/${clinicId}/patients/${patientId}`, {
      headers: { "X-Tidepool-Session-Token": token, Accept: "application/json" },
    });
    if (!r.ok) return null;
    const p: any = await r.json();
    const bgm = p?.summary?.bgmStats;
    if (!bgm?.dates) return null; // no summary computed yet -> treat as still calculating
    const outdated =
      bgm.dates.hasOutdatedSince === true ||
      (Array.isArray(bgm.dates.outdatedReason) && bgm.dates.outdatedReason.length > 0);
    const total = bgm.periods?.[periodKey]?.totalRecords;
    return { total: typeof total === "number" ? total : null, outdated };
  } catch {
    return null;
  }
}

// Delete every dataset of one (custodial, test-seeded) patient. Used before an SMBG re-upload:
// uploads open a new dataset each time and SMBG records carry no origin id, so nothing dedupes a
// re-upload against the earlier, partially ingested one (and SMBG values are randomly generated per
// call), which double-counted records (seen: 10232 of 6000). Deleting first makes a retry clean.
async function deletePatientDatasets(creds: Credentials, patientId: string, token: string): Promise<number> {
  const headers = { "X-Tidepool-Session-Token": token, Accept: "application/json" };
  const r = await fetch(`${creds.baseUrl}/v1/users/${patientId}/data_sets`, { headers });
  if (!r.ok) throw new Error(`Listing datasets for ${patientId} failed: HTTP ${r.status}`);
  const sets: { id: string }[] = await r.json();
  for (const d of sets) {
    const del = await fetch(`${creds.baseUrl}/v1/datasets/${d.id}`, { method: "DELETE", headers });
    if (!del.ok) throw new Error(`Deleting dataset ${d.id} of ${patientId} failed: HTTP ${del.status}`);
  }
  return sets.length;
}

// Upload + confirm ONE SMBG patient. Unlike CGM, qa2 has been seen dropping SMBG records from the
// MIDDLE of an upload (100/day x 14 days landed as 823 of 1400 with firstData intact), so a
// firstData check is not enough: confirm the summary's record count for the dashboard's period is
// EXACTLY `expectedTotal`. Never act while the summary is still recalculating; once it has settled
// short (records dropped) or over (duplicates), delete the patient's datasets and upload afresh.
async function seedSMBGUploadAndConfirm(
  label: string,
  patientId: string,
  uploadOnce: () => Promise<void>,
  expectedTotal: number,
  periodKey: string,
  clinicId: string,
  creds: Credentials,
  pollToken: string | null,
  retry = true // false: wait for the count to settle, then accept it even if short (no delete/re-upload)
): Promise<void> {
  console.log(`uploading ${label}`);
  await uploadOnce();
  if (!pollToken) return;

  const maxReuploads = 4;
  const maxPolls = 120; // safety cap (~10 min at the poll interval)
  // For large SMBG uploads the summary can report "not outdated" while records are still landing
  // (seen: judged settled at 509/6000, then climbing to 5879 untouched). Only treat the count as
  // final once it is unchanged for STABLE_POLLS consecutive polls; deleting earlier destroys data
  // that was still arriving.
  const STABLE_POLLS = 3;
  let reuploads = 0;
  let last: number | null = null;
  let stable = 0;
  let pollsWithoutSummary = 0;
  for (let poll = 0; poll < maxPolls; poll++) {
    await utils.sleep(SORT_ORDER_POLL_INTERVAL_MS);
    const s = await bgmPeriodTotal(creds, clinicId, patientId, pollToken, periodKey);
    if (!s) {
      // No summary at all: the upload was most likely lost, so clear and upload again.
      if (++pollsWithoutSummary < SEED_NO_SUMMARY_REUPLOAD_POLLS || !retry || reuploads >= maxReuploads) continue;
      reuploads++;
      pollsWithoutSummary = 0;
      const removed = await deletePatientDatasets(creds, patientId, pollToken);
      console.log(`  re-uploading ${label} (${reuploads}/${maxReuploads}) — no summary after the upload; deleted ${removed} dataset(s) first`);
      await uploadOnce();
      continue;
    }
    pollsWithoutSummary = 0;
    stable = s.total === last ? stable + 1 : 0;
    last = s.total;
    if (s.total === expectedTotal) {
      console.log(`  ✓ ${label} data complete (${s.total}/${expectedTotal} in ${periodKey})`);
      return;
    }
    if (s.outdated || stable < STABLE_POLLS) continue;
    if (!retry) {
      console.log(`  ~ ${label} accepted partial data (${s.total}/${expectedTotal} in ${periodKey}); retries disabled`);
      return;
    }
    if (reuploads >= maxReuploads) break;
    reuploads++;
    const removed = await deletePatientDatasets(creds, patientId, pollToken);
    console.log(
      `  re-uploading ${label} (${reuploads}/${maxReuploads}) — summary settled at ${s.total}/${expectedTotal} records; deleted ${removed} dataset(s) first`
    );
    await uploadOnce();
    last = null;
    stable = 0;
  }
  console.log(`  ⚠ ${label} STILL incomplete (${last}/${expectedTotal} in ${periodKey})`);
  throw new Error(`${label}: SMBG data still incomplete (${last}/${expectedTotal} records in ${periodKey})`);
}

/**
 * Seed distinct patients that exercise the WITHIN-section sort order (force-ranking) of the TIDE
 * dashboard (PROD-300 / WEB-4460). `sectionCounts` maps a dashboard section title (a key of
 * sortOrderLookup) to how many patients to create in it. When a count is > 1, this creates that
 * many DISTINCT patients spread evenly across that section's sort metric, so a test can assert
 * their order. Each patient is named `<slug>-rank<k>-<label>`, where rank 0 is the most-severe
 * (expected first) and <label> records the metric value — e.g. `cgm-rank0-40pct` (40% CGM wear)
 * ... `cgm-rank4-68pct`. All data is whole-UTC-day aligned over two adjacent 14-day periods, so
 * view it at the dashboard's 14-day period.
 */
export async function createSortOrderDashboardOffset(
  sectionCounts: Record<string, number>,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  // Build the ordered (section, rank, patient) plan up front so patient creation and data upload
  // iterate in exactly the same order (and so each row's id stays with its rank).
  const planned: { section: string; rank: number; patient: SortOrderPatient; fullName: string; patientId?: string }[] = [];
  for (const section in sectionCounts) {
    const spec = sortOrderLookup[section];
    if (!spec) {
      console.log(`No sort-order generator for section "${section}" — skipping`);
      continue;
    }
    const n = sectionCounts[section];
    for (let rank = 0; rank < n; rank++) {
      const patient = spec.gen(rank, n);
      planned.push({ section, rank, patient, fullName: `${spec.slug}-rank${rank}-${patient.label}` });
    }
  }

  console.log(`Creating ${planned.length} sort-order patients`);
  const patientIds: string[] = [];
  for (const p of planned) {
    const payload = {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: p.fullName,
      tags: [],
      connectDexcom: false,
    };
    const patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
    if (patientId) {
      p.patientId = patientId;
      patientIds.push(patientId);
    }
  }

  addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);

  // Anchor the end of period2 at UTC midnight (as createPerDayDashboardOffset does) so every
  // uploaded day is a whole UTC day and the dashboard's day-bucketed percentages — and therefore
  // the force-rank order — are deterministic from one run to the next.
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  // A single login token reused for the per-patient ingestion poll below.
  const pollToken = await sortOrderLogin(creds);
  if (!pollToken) console.log("Could not obtain a poll token; seeding WITHOUT ingestion verification");

  // Only the Drop-in-TIR category needs the PREVIOUS 14-day period (for the current-vs-previous TIR
  // delta); every other category is judged on the current 14 days alone, so uploading just the
  // current period for those ~halves the data volume.
  const seedPatients: SeedPatient[] = planned.map((p) => ({
    patientId: p.patientId,
    fullName: p.fullName,
    cbgValues: p.patient.cbgValues,
    daysPeriod1: p.patient.daysPeriod1,
    daysPeriod2: p.patient.daysPeriod2,
    needsBothPeriods: p.section.toLowerCase().includes("drop"),
  }));

  await seedRunPool(seedPatients, SORT_ORDER_UPLOAD_CONCURRENCY, (p) =>
    seedUploadAndConfirm(p, end, clinicId, creds, pollToken)
  );
}

/**
 * Seed patients that exercise the TIDE dashboard's ROUNDING + BOUNDARY behaviour (BACK-4387).
 *
 * BACK-4387 rule under test: each patient's raw percentage is BANKER'S-ROUNDED to a whole percent
 * BEFORE it is compared against the category threshold, and thresholds are INCLUSIVE (>=). So a
 * patient is classified on the whole-percent value the dashboard displays, not on the raw value.
 *
 * To test the rounding direction cleanly we STRADDLE each boundary (raw values land near x.4 and
 * x.6, never exactly on the x.5 banker's midpoint, which the ~0.025%/reading granularity cannot hit
 * reliably anyway). Each boundary gets: one case that rounds DOWN below the threshold (expected NOT
 * flagged -> Meeting Targets), and one/two that round UP to or sit above it (expected flagged).
 *
 * Every patient is whole-UTC-day per-day CGM data over the 14-day period (same mechanism as the
 * sort-order seeder); view at the dashboard's 14-day period. Readings total 288 * 14 = 4032 at 100%
 * CGM wear. The patient name encodes the case so the test can assert both the displayed rounded
 * value and the expected category:  <metric>-raw<R>-disp<D>-<EXP>
 *   R   = approximate raw percent (p = decimal point, e.g. 0p6 = 0.6%)
 *   D   = expected whole-percent the dashboard should DISPLAY after rounding
 *   EXP = expected category: VL=Very Low, LOW=Low, HIGH=High, VH=Very High,
 *         CGM=Low CGM Wear, DROP=Drop in TIR, MT=Meeting Targets (not flagged)
 *
 * Seed patient matrix (raw -> displayed -> category), 20 patients:
 *
 *   Very Low   (% time < 54 mg/dL, flag when rounded >= 1%)
 *     raw 0.4% -> disp 0 -> MT    (rounds DOWN below 1 -> not flagged)
 *     raw 0.6% -> disp 1 -> VL    (rounds UP to 1 -> flagged at boundary)
 *     raw 1.4% -> disp 1 -> VL    (rounds DOWN to 1 -> still flagged)
 *     raw 1.6% -> disp 2 -> VL    (rounds UP to 2)
 *   Low        (% time < 70 mg/dL, flag when rounded >= 4%; kept out of Very Low: 0% < 54)
 *     raw 3.4% -> disp 3 -> MT    (rounds DOWN below 4 -> not flagged)
 *     raw 3.6% -> disp 4 -> LOW   (rounds UP to 4 -> flagged at boundary)
 *     raw 4.4% -> disp 4 -> LOW   (rounds DOWN to 4 -> still flagged)
 *     raw 4.6% -> disp 5 -> LOW   (rounds UP to 5)
 *   High       (% time > 180 mg/dL, flag when rounded >= 25%)
 *     raw 24.4% -> disp 24 -> MT   (rounds DOWN below 25 -> not flagged)
 *     raw 24.6% -> disp 25 -> HIGH (rounds UP to 25 -> flagged at boundary)
 *     raw 25.4% -> disp 25 -> HIGH (rounds DOWN to 25 -> still flagged)
 *   Very High  (% time > 250 mg/dL, flag when rounded >= 5%)
 *     raw 4.4% -> disp 4 -> MT   (rounds DOWN below 5 -> not flagged)
 *     raw 4.6% -> disp 5 -> VH   (rounds UP to 5 -> flagged at boundary)
 *     raw 5.4% -> disp 5 -> VH   (rounds DOWN to 5 -> still flagged)
 *   Low CGM Wear (% CGM wear, flag when rounded < 70%)
 *     raw 69.4% -> disp 69 -> CGM (rounds to 69 -> < 70 -> flagged)
 *     raw 69.6% -> disp 70 -> MT  (rounds UP to 70 -> NOT flagged: rounding lifts it to the target)
 *     raw 70.4% -> disp 70 -> MT  (rounds DOWN to 70 -> not flagged)
 *   Drop in TIR (current-vs-previous TIR delta, flag when rounded >= 15%)
 *     raw 14.4% -> disp 14 -> MT   (rounds DOWN below 15 -> not flagged)
 *     raw 14.6% -> disp 15 -> DROP (rounds UP to 15 -> flagged at boundary)
 *     raw 15.4% -> disp 15 -> DROP (rounds DOWN to 15 -> still flagged)
 */
export async function createRoundingBoundaryDashboardOffset(
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  const TOTAL = SORT_ORDER_READINGS_PER_DAY * SORT_ORDER_DAYS; // 4032 readings over the period
  // Convert a target percent of the period into a whole reading count.
  const pctToCount = (pct: number) => Math.round((pct / 100) * TOTAL);
  // Spread `total` readings across the 14 days as evenly as possible (totals, not placement, drive
  // the whole-period percentages, so an even spread is sufficient and keeps each day well-formed).
  const spread = (total: number): number[] => {
    const base = Math.floor(total / SORT_ORDER_DAYS);
    let rem = total - base * SORT_ORDER_DAYS;
    return Array.from({ length: SORT_ORDER_DAYS }, () => base + (rem-- > 0 ? 1 : 0));
  };
  // 14 full-wear days (288 readings each) with `count` readings in `bucket`, remainder in range.
  const fullWearDays = (bucket: number, count: number): number[][] =>
    spread(count).map((c) => sortOrderDay({ [bucket]: c }, SORT_ORDER_READINGS_PER_DAY));
  // 14 days all in range but with fewer total readings -> reduced CGM wear.
  const reducedWearDays = (totalReadings: number): number[][] =>
    spread(totalReadings).map((c) => sortOrderDay({}, c));
  // 14 full-wear, 100%-in-range days (the "previous" period baseline for a TIR drop).
  const fullInRangeDays = (): number[][] =>
    Array.from({ length: SORT_ORDER_DAYS }, () => sortOrderDay({}, SORT_ORDER_READINGS_PER_DAY));

  type Kind = "below54" | "below70" | "above180" | "above250" | "wear" | "drop";
  const cases: { name: string; kind: Kind; raw: number }[] = [
    // Very Low boundary (bucket 0 = 2.9 mmol/L = 52 mg/dL, < 54)
    { name: "vl-raw0p4-disp0-MT", kind: "below54", raw: 0.4 },
    { name: "vl-raw0p6-disp1-VL", kind: "below54", raw: 0.6 },
    { name: "vl-raw1p4-disp1-VL", kind: "below54", raw: 1.4 },
    { name: "vl-raw1p6-disp2-VL", kind: "below54", raw: 1.6 },
    // Low boundary (bucket 1 = 3.1 mmol/L = 56 mg/dL, < 70 but not < 54)
    { name: "low-raw3p4-disp3-MT", kind: "below70", raw: 3.4 },
    { name: "low-raw3p6-disp4-LOW", kind: "below70", raw: 3.6 },
    { name: "low-raw4p4-disp4-LOW", kind: "below70", raw: 4.4 },
    { name: "low-raw4p6-disp5-LOW", kind: "below70", raw: 4.6 },
    // High boundary (bucket 4 = 10.2 mmol/L = 184 mg/dL, > 180)
    { name: "high-raw24p4-disp24-MT", kind: "above180", raw: 24.4 },
    { name: "high-raw24p6-disp25-HIGH", kind: "above180", raw: 24.6 },
    { name: "high-raw25p4-disp25-HIGH", kind: "above180", raw: 25.4 },
    // Very High boundary (bucket 5 = 14.0 mmol/L = 252 mg/dL, > 250)
    { name: "vhigh-raw4p4-disp4-MT", kind: "above250", raw: 4.4 },
    { name: "vhigh-raw4p6-disp5-VH", kind: "above250", raw: 4.6 },
    { name: "vhigh-raw5p4-disp5-VH", kind: "above250", raw: 5.4 },
    // Low CGM Wear boundary (reduced readings/day)
    { name: "cgm-raw69p4-disp69-CGM", kind: "wear", raw: 69.4 },
    { name: "cgm-raw69p6-disp70-MT", kind: "wear", raw: 69.6 },
    { name: "cgm-raw70p4-disp70-MT", kind: "wear", raw: 70.4 },
    // Drop-in-TIR boundary (previous period 100% TIR; current period drops `raw`% to High)
    { name: "drop-raw14p4-disp14-MT", kind: "drop", raw: 14.4 },
    { name: "drop-raw14p6-disp15-DROP", kind: "drop", raw: 14.6 },
    { name: "drop-raw15p4-disp15-DROP", kind: "drop", raw: 15.4 },
  ];

  const seedPatients: SeedPatient[] = cases.map((rc) => {
    let daysPeriod1: number[][];
    let daysPeriod2: number[][];
    let needsBothPeriods = false;
    switch (rc.kind) {
      case "below54":
        daysPeriod2 = fullWearDays(0, pctToCount(rc.raw));
        daysPeriod1 = daysPeriod2;
        break;
      case "below70":
        daysPeriod2 = fullWearDays(1, pctToCount(rc.raw));
        daysPeriod1 = daysPeriod2;
        break;
      case "above180":
        daysPeriod2 = fullWearDays(4, pctToCount(rc.raw));
        daysPeriod1 = daysPeriod2;
        break;
      case "above250":
        daysPeriod2 = fullWearDays(5, pctToCount(rc.raw));
        daysPeriod1 = daysPeriod2;
        break;
      case "wear":
        daysPeriod2 = reducedWearDays(pctToCount(rc.raw));
        daysPeriod1 = daysPeriod2;
        break;
      case "drop":
        daysPeriod1 = fullInRangeDays();
        daysPeriod2 = fullWearDays(4, pctToCount(rc.raw));
        needsBothPeriods = true;
        break;
    }
    return {
      fullName: rc.name,
      cbgValues: SORT_ORDER_CBG_VALUES,
      daysPeriod1,
      daysPeriod2,
      needsBothPeriods,
    };
  });

  console.log(`Creating ${seedPatients.length} rounding-boundary patients`);
  const patientIds: string[] = [];
  const createdIds = await createAndTagPatients(seedPatients.map((sp) => sp.fullName), clinicId, tagId, creds);
  seedPatients.forEach((sp, i) => (sp.patientId = createdIds[i]));
  patientIds.push(...createdIds);

  // Anchor the end of the period at UTC midnight so every uploaded day is a whole UTC day and the
  // percentages — and therefore the rounding — are deterministic from one run to the next.
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  const pollToken = await sortOrderLogin(creds);
  if (!pollToken) console.log("Could not obtain a poll token; seeding WITHOUT ingestion verification");

  await seedRunPool(seedPatients, SORT_ORDER_UPLOAD_CONCURRENCY, (p) =>
    seedUploadAndConfirm(p, end, clinicId, creds, pollToken)
  );
}

// ===========================================================================
// Overlapping-range scenarios — used by playwright-dashboard-tests dashboards19.
//
// The summary's "any low" range (< 70 mg/dL) includes "very low" (< 54 mg/dL), and "any high"
// (> 180 mg/dL) includes "very high" (> 250 mg/dL) (platform summary/types/glucose.go). Each patient
// here mixes readings from the narrow range and the rest of the wider range, so a test can check
// that the TIDE Low / High categories are judged on the combined total.
// ===========================================================================

/**
 * One patient of {@link createRangeMixDashboardOffset}: the percent of the period's readings in each
 * band. Bands do not overlap; the rest of the readings are in range (4.0 mmol/L). CGM wear is 100%
 * unless createRangeMixDashboardOffset is given `periodReadings`.
 */
export interface RangeMixPatient {
  fullName: string;
  veryLowPct?: number; // 2.9 mmol/L = 52 mg/dL (< 54: counts toward very low AND any low)
  lowPct?: number; // 3.1 mmol/L = 56 mg/dL (54-69: counts toward any low only)
  highPct?: number; // 10.2 mmol/L = 184 mg/dL (181-250: counts toward any high only)
  veryHighPct?: number; // 14.0 mmol/L = 252 mg/dL (> 250: counts toward very high AND any high)
  /**
   * Band mix for an equal-length PREVIOUS period, uploaded before the current one. Give it to
   * produce a time-in-range change (Drop in TIR); `{}` means 100% in range. Omit for no previous data.
   */
  previous?: Omit<RangeMixPatient, "fullName" | "previous">;
}

/**
 * Seed patients whose readings mix several glucose bands in exact proportions, with `periodDays`
 * whole UTC days of data at 100% CGM wear ending at UTC midnight `offsetTimeMinutes` ago. Each
 * band's percent is converted to a whole number of readings over the period (288/day) and spread
 * evenly across the days. A patient with `previous` also gets an equal previous period before the
 * current one. Uses the shared parallel pool + per-patient ingestion confirmation.
 *
 * `periodReadings` (optional) sets the total readings per period instead of 288/day, spread evenly
 * across the days; band percents are then taken of that total. Use it to hit percents the full-wear
 * total can't express exactly: e.g. 4000 readings over 14 days makes one reading 0.025%, so 0.5%,
 * 4.5% and 24.5% are exact. With it set, each patient's readiness gate also requires the summary's
 * `${periodDays}d` period to hold exactly `periodReadings` CGM records.
 */
export async function createRangeMixDashboardOffset(
  patients: RangeMixPatient[],
  periodDays: number,
  offsetTimeMinutes: number,
  clinicId: string,
  tagId: string,
  creds: Credentials,
  periodReadings?: number
) {
  const total = periodReadings ?? SORT_ORDER_READINGS_PER_DAY * periodDays;
  const toCount = (pct = 0) => Math.round((pct / 100) * total);
  const spread = (count: number): number[] => {
    const base = Math.floor(count / periodDays);
    let rem = count - base * periodDays;
    return Array.from({ length: periodDays }, () => base + (rem-- > 0 ? 1 : 0));
  };
  const pct = (n: number) => `${((n / total) * 100).toFixed(3)}%`;
  const dayTotals = spread(total);
  const exactCounts = periodReadings !== undefined;

  // SORT_ORDER_CBG_VALUES buckets: 0 = 2.9, 1 = 3.1, 4 = 10.2, 5 = 14.0 (2 = 4.0 in range).
  const bandDays = (label: string, b: Omit<RangeMixPatient, "fullName" | "previous">): number[][] => {
    const counts = { 0: toCount(b.veryLowPct), 1: toCount(b.lowPct), 4: toCount(b.highPct), 5: toCount(b.veryHighPct) };
    if (exactCounts) {
      // An exact-count case must convert to a whole reading count, or its percent isn't the one asked for.
      for (const [band, pctIn] of [[0, b.veryLowPct], [1, b.lowPct], [4, b.highPct], [5, b.veryHighPct]] as const) {
        const want = ((pctIn ?? 0) / 100) * total;
        if (Math.abs(want - counts[band]) > 1e-6) {
          throw new Error(`${label}: ${pctIn}% of ${total} readings is ${want}, not a whole reading count`);
        }
      }
    }
    const perDay = Object.fromEntries(Object.entries(counts).map(([k, n]) => [k, spread(n)]));
    const inRange = total - counts[0] - counts[1] - counts[4] - counts[5];
    console.log(
      `  ${label}: very low ${pct(counts[0])}, any low ${pct(counts[0] + counts[1])}, ` +
        `very high ${pct(counts[5])}, any high ${pct(counts[4] + counts[5])}, in range ${pct(inRange)}` +
        (exactCounts ? ` (${counts[0]}/${counts[0] + counts[1]}/${counts[5]}/${counts[4] + counts[5]} of ${total})` : "")
    );
    return Array.from({ length: periodDays }, (_, d) =>
      sortOrderDay({ 0: perDay[0][d], 1: perDay[1][d], 4: perDay[4][d], 5: perDay[5][d] }, dayTotals[d])
    );
  };
  const seedPatients: SeedPatient[] = patients.map((p) => {
    const current = bandDays(p.fullName, p);
    const previous = p.previous ? bandDays(`${p.fullName} (previous period)`, p.previous) : current;
    return {
      fullName: p.fullName,
      cbgValues: SORT_ORDER_CBG_VALUES,
      daysPeriod1: previous,
      daysPeriod2: current,
      needsBothPeriods: !!p.previous,
      expectedCgmRecords: exactCounts ? { period: `${periodDays}d`, records: total } : undefined,
    };
  });

  console.log(
    `Creating ${seedPatients.length} range-mix patients (${periodDays}-day period, ${total} readings/period)`
  );
  const patientIds: string[] = [];
  const createdIds = await createAndTagPatients(seedPatients.map((sp) => sp.fullName), clinicId, tagId, creds);
  seedPatients.forEach((sp, i) => (sp.patientId = createdIds[i]));
  patientIds.push(...createdIds);

  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  const pollToken = await sortOrderLogin(creds);
  if (!pollToken) console.log("Could not obtain a poll token; seeding WITHOUT ingestion verification");

  await seedRunPool(seedPatients, SORT_ORDER_UPLOAD_CONCURRENCY, (p) =>
    seedUploadAndConfirm(p, end, clinicId, creds, pollToken)
  );
}

// ===========================================================================
// Category placement scenarios with a configurable period length — used by
// playwright-dashboard-tests dashboards1-4 (data recency / summary period) and dashboards5 (DSA).
//
// Reuses the sort-order generators (sortOrderLookup), which are designed so each patient lands in
// exactly ONE TIDE V2 category (categories are mutually exclusive in priority order), but lets the
// caller choose how many whole UTC days of the current period to upload (1 / 7 / 14 / 30), so a
// patient keeps ~100% CGM wear at the summary period under test (14 days of data viewed at a 30-day
// period would otherwise read as ~47% wear and fall into Low CGM Wear).
// ===========================================================================

// Repeat a generator's per-day pattern to exactly `days` days (the generators emit identical days).
function categoryDays(days: number[][], count: number): number[][] {
  return Array.from({ length: count }, (_, i) => days[i % days.length]);
}

// Build the SeedPatient for one category patient. `periodDays` sets the current period length;
// only Drop in TIR also uploads an equal-length previous period (for the TIR delta).
function categorySeedPatient(categoryKey: string, rank: number, count: number, periodDays: number, fullName: string): SeedPatient | null {
  const spec = sortOrderLookup[categoryKey];
  if (!spec) {
    console.log(`No category generator for "${categoryKey}" — skipping`);
    return null;
  }
  const p = spec.gen(rank, count);
  return {
    fullName,
    cbgValues: p.cbgValues,
    daysPeriod1: categoryDays(p.daysPeriod1, periodDays),
    daysPeriod2: categoryDays(p.daysPeriod2, periodDays),
    needsBothPeriods: categoryKey.toLowerCase().includes("drop"),
  };
}

/**
 * An exact-CGM-wear patient for createCategoryDashboardOffset: all readings in range (4.0 mmol/L),
 * with `wearPct` percent of the period's 5-minute slots filled. Used for the CGM-wear 70% boundary
 * (BACK-4487): e.g. ~69.8% raw wear DISPLAYS as 70% (banker's-rounded) and so must not be in
 * Low CGM Wear, while the patient must still appear in some category (Meeting Targets).
 */
export interface WearPatient {
  name: string; // suffix; the patient is named `<namePrefix>-<name>`
  wearPct: number; // target raw CGM wear percent over the period
  // Optional percent of each day's readings at 3.1 mmol/L (below 3.9 but not below 3.0), so the
  // patient's data meets Low; the rest stay in range. E.g. WEB-1638: < 70% wear at 24 hours must keep
  // such a patient out of Low because the 1-day summary withholds its time-in-range percents.
  lowPct?: number;
  // Optional exact number of each day's readings at 2.9 mmol/L (52 mg/dL: very low, and so also any
  // low), e.g. BACK-4487: 201 readings with 10 very low must land in Very Low at 24 hours.
  veryLowReadings?: number;
  // Optional exact number of each day's readings at 10.2 mmol/L (184 mg/dL: high, not very high).
  highReadings?: number;
  // Optional equal-length PREVIOUS period of all-in-range readings at this wear, uploaded before the
  // current one, for a time-in-range change. E.g. BACK-4487: a previous day at 201 readings (69.79%)
  // must still count toward % Change in TIR.
  previous?: { wearPct: number };
}

// `periodDays` whole days holding round(wearPct% of the period's slots) readings, spread as evenly
// as possible across the days (each day starts at 00:00, so the readiness gate still applies), in
// range except for the optional low / very-low / high readings.
// One day is 288 slots, so a 1-day period can only hit wear in steps of ~0.35% — pick wearPct so the
// rounded count lands where intended (69.8% -> 201/288 = 69.79%; 69.4% -> 200 = 69.44%).
function wearPatientDays(
  wearPct: number,
  periodDays: number,
  lowPct = 0,
  veryLowReadings = 0,
  highReadings = 0
): number[][] {
  const total = Math.round((wearPct / 100) * SORT_ORDER_READINGS_PER_DAY * periodDays);
  const base = Math.floor(total / periodDays);
  let rem = total - base * periodDays;
  return Array.from({ length: periodDays }, () => {
    const dayTotal = base + (rem-- > 0 ? 1 : 0);
    const low = Math.round((lowPct / 100) * dayTotal);
    if (low + veryLowReadings + highReadings > dayTotal) {
      throw new Error(`wear patient: ${low + veryLowReadings + highReadings} out-of-range readings exceed ${dayTotal} per day`);
    }
    const counts: Record<number, number> = {};
    if (veryLowReadings > 0) counts[0] = veryLowReadings;
    if (low > 0) counts[1] = low;
    if (highReadings > 0) counts[4] = highReadings;
    return sortOrderDay(counts, dayTotal);
  });
}

// Current (and optional previous) period days for one WearPatient, with a one-line description.
function wearPatientSeed(w: WearPatient, periodDays: number): { current: number[][]; previous?: number[][]; note: string } {
  const current = wearPatientDays(w.wearPct, periodDays, w.lowPct ?? 0, w.veryLowReadings ?? 0, w.highReadings ?? 0);
  const previous = w.previous ? wearPatientDays(w.previous.wearPct, periodDays) : undefined;
  const sum = (days: number[][], i?: number) =>
    days.reduce((a, d) => a + (i === undefined ? d.reduce((x, y) => x + y, 0) : d[i]), 0);
  const slots = SORT_ORDER_READINGS_PER_DAY * periodDays;
  const readings = sum(current);
  const parts = [`${readings} readings (${((readings / slots) * 100).toFixed(2)}% wear)`];
  const pctOf = (n: number) => `${((n / readings) * 100).toFixed(2)}%`;
  if (sum(current, 0)) parts.push(`very low ${sum(current, 0)} (${pctOf(sum(current, 0))})`);
  if (sum(current, 1)) parts.push(`low ${pctOf(sum(current, 1))}`);
  if (sum(current, 4)) parts.push(`high ${sum(current, 4)} (${pctOf(sum(current, 4))})`);
  if (previous) parts.push(`previous period ${sum(previous)} readings in range (${((sum(previous) / slots) * 100).toFixed(2)}% wear)`);
  return { current, previous, note: parts.join(", ") };
}

/**
 * Seed patients that each land in one known TIDE V2 category, with `periodDays` whole UTC days of
 * data ending at UTC midnight `offsetTimeMinutes` ago. `categoryCounts` maps a category key (a
 * sortOrderLookup key, e.g. "Very Low > 1% Time below 3.0 mmol/L") to how many patients to create.
 * Patients are named `<namePrefix>-<slug>` (or `<namePrefix>-<slug>-r<k>` when count > 1, rank 0 =
 * most severe), so a test can tell which batch each row came from. Seeding uses the shared parallel
 * pool + per-patient ingestion confirmation (re-upload if records were dropped).
 *
 * `wearPatients` optionally adds exact-CGM-wear patients (see {@link WearPatient}) to the batch, for
 * boundary cases the category generators can't express (e.g. the 70% wear boundary, BACK-4487).
 */
export async function createCategoryDashboardOffset(
  categoryCounts: Record<string, number>,
  periodDays: number,
  offsetTimeMinutes: number,
  namePrefix: string,
  clinicId: string,
  tagId: string,
  creds: Credentials,
  wearPatients: WearPatient[] = []
) {
  await createCategoryDashboardBatches(
    [{ categoryCounts, periodDays, offsetTimeMinutes, namePrefix, wearPatients }],
    clinicId,
    tagId,
    creds
  );
}

/** One batch for createCategoryDashboardBatches: the arguments of createCategoryDashboardOffset. */
export interface CategoryBatchSpec {
  categoryCounts: Record<string, number>;
  periodDays: number;
  offsetTimeMinutes: number;
  namePrefix: string;
  wearPatients?: WearPatient[];
}

/**
 * Several createCategoryDashboardOffset batches seeded as ONE: every batch's patients are created
 * and tagged together, then uploaded and confirmed in a single pool of SORT_ORDER_UPLOAD_CONCURRENCY,
 * each patient with its own batch's period and end. Same number of uploads in flight as one batch,
 * but no batch waits for the previous batch's slowest patient (and its re-uploads) to finish.
 */
export async function createCategoryDashboardBatches(
  batches: CategoryBatchSpec[],
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  const jobs: { p: SeedPatient; end: Date }[] = [];
  for (const b of batches) {
    const end = new Date(Date.now() - b.offsetTimeMinutes * 60000);
    end.setUTCHours(0, 0, 0, 0);
    const before = jobs.length;
    for (const key in b.categoryCounts) {
      const n = b.categoryCounts[key];
      const slug = sortOrderLookup[key]?.slug ?? "unknown";
      for (let rank = 0; rank < n; rank++) {
        const fullName = n > 1 ? `${b.namePrefix}-${slug}-r${rank}` : `${b.namePrefix}-${slug}`;
        const sp = categorySeedPatient(key, rank, n, b.periodDays, fullName);
        if (sp) jobs.push({ p: sp, end });
      }
    }
    for (const w of b.wearPatients ?? []) {
      const { current, previous, note } = wearPatientSeed(w, b.periodDays);
      console.log(`  wear patient ${b.namePrefix}-${w.name}: target ${w.wearPct}% -> ${note}`);
      jobs.push({
        p: {
          fullName: `${b.namePrefix}-${w.name}`,
          cbgValues: SORT_ORDER_CBG_VALUES,
          daysPeriod1: previous ?? current,
          daysPeriod2: current,
          needsBothPeriods: !!previous,
        },
        end,
      });
    }
    console.log(`Creating ${jobs.length - before} category patients (${b.periodDays}-day period, prefix ${b.namePrefix})`);
  }

  const createdIds = await createAndTagPatients(jobs.map((j) => j.p.fullName), clinicId, tagId, creds);
  jobs.forEach((j, i) => (j.p.patientId = createdIds[i]));

  const pollToken = await sortOrderLogin(creds);
  if (!pollToken) console.log("Could not obtain a poll token; seeding WITHOUT ingestion verification");

  await seedRunPool(jobs, SORT_ORDER_UPLOAD_CONCURRENCY, ({ p, end }) =>
    seedUploadAndConfirm(p, end, clinicId, creds, pollToken)
  );
}

/**
 * DSA (personal account) variant of {@link createCategoryDashboardOffset}: upload one patient's
 * worth of category data (`categoryKey`, a sortOrderLookup key) to the account `dsaCreds` logs
 * into — `periodDays` whole UTC days ending at UTC midnight `offsetTimeMinutes` ago (plus an equal
 * previous period for Drop in TIR). There is no clinic summary to poll before the account is shared
 * with a clinic, so the caller confirms placement on the dashboard afterwards.
 */
export async function createDSACategoryData(
  categoryKey: string,
  periodDays: number,
  offsetTimeMinutes: number,
  dsaCreds: Credentials
) {
  const p = categorySeedPatient(categoryKey, 0, 1, periodDays, categoryKey);
  if (!p) throw new Error(`No category generator for "${categoryKey}"`);
  const uploadDays = p.needsBothPeriods ? [...p.daysPeriod1, ...p.daysPeriod2] : p.daysPeriod2;
  await uploadDSAAndConfirm(categoryKey, p.cbgValues, uploadDays, offsetTimeMinutes, dsaCreds);
}

/**
 * DSA (personal account) variant of the exact-wear patients of {@link createCategoryDashboardOffset}:
 * upload one {@link WearPatient}'s data to the account `dsaCreds` logs into — `periodDays` whole UTC
 * days ending at UTC midnight `offsetTimeMinutes` ago (plus its previous period, if it has one). Used
 * for BACK-4487's new-clinic-patient path: a 24-hour summary computed before the account joins a clinic
 * must still carry its time-in-range percents into the clinic once the share is accepted.
 */
export async function createDSAWearData(
  w: WearPatient,
  periodDays: number,
  offsetTimeMinutes: number,
  dsaCreds: Credentials
) {
  const { current, previous, note } = wearPatientSeed(w, periodDays);
  console.log(`DSA wear patient ${w.name}: target ${w.wearPct}% -> ${note}`);
  const uploadDays = previous ? [...previous, ...current] : current;
  await uploadDSAAndConfirm(w.name, SORT_ORDER_CBG_VALUES, uploadDays, offsetTimeMinutes, dsaCreds);
}

// Upload `uploadDays` (ending at UTC midnight `offsetTimeMinutes` ago) to a DSA account, then gate on
// the account's own CGM summary reaching back to the first upload slot (re-uploading if records were
// dropped), as seedUploadAndConfirm does for clinic patients.
async function uploadDSAAndConfirm(
  label: string,
  cbgValues: number[],
  uploadDays: number[][],
  offsetTimeMinutes: number,
  dsaCreds: Credentials
) {
  const categoryKey = label;
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - 1440 * uploadDays.length * 60000);
  const uploadOnce = () => uploadToCustodial.uploadToDSAPerDay(start, end, cbgValues, uploadDays, dsaCreds);

  console.log(`uploading DSA ${categoryKey}`);
  await uploadOnce();

  // Readiness gate, same rules as seedUploadAndConfirm but read through the account's OWN summary
  // (the patient has not joined a clinic yet): qa2 drops the OLDEST records of a large upload, which
  // for Drop in TIR removes the previous period and with it the drop (seen 2026-12-11: the invited
  // Drop patient never reached the Drop category). Complete = firstData reaches the first upload slot.
  // A CGM re-upload is safe: the CGM summary ignores records at already-present times.
  const session = await dsaLogin(dsaCreds);
  if (!session) throw new Error(`DSA ${categoryKey}: could not log in as the account to confirm its upload`);
  const completeBefore = start.getTime() + 5 * 60000;
  const maxReuploads = 4;
  const maxPolls = 72; // safety cap (~6 min at the poll interval)
  let reuploads = 0;
  let pollsWithoutSummary = 0;
  for (let poll = 0; poll < maxPolls; poll++) {
    await utils.sleep(SORT_ORDER_POLL_INTERVAL_MS);
    const s = await ownCgmSummary(dsaCreds, session);
    if (!s) {
      // No summary at all: the upload was most likely lost, so upload again.
      if (++pollsWithoutSummary < SEED_NO_SUMMARY_REUPLOAD_POLLS || reuploads >= maxReuploads) continue;
      reuploads++;
      pollsWithoutSummary = 0;
      console.log(`  re-uploading DSA ${categoryKey} (${reuploads}/${maxReuploads}) — no summary after the upload`);
      await uploadOnce();
      continue;
    }
    pollsWithoutSummary = 0;
    if (s.firstData && s.firstData.getTime() <= completeBefore) {
      console.log(`  ✓ DSA ${categoryKey} data complete`);
      return;
    }
    if (s.outdated) continue;
    if (reuploads >= maxReuploads) break;
    reuploads++;
    console.log(`  re-uploading DSA ${categoryKey} (${reuploads}/${maxReuploads}) — summary settled but incomplete`);
    await uploadOnce();
  }
  console.log(`  ⚠ DSA ${categoryKey} STILL incomplete`);
  throw new Error(`DSA ${categoryKey}: CGM data still incomplete after ${reuploads} re-upload(s)`);
}

async function dsaLogin(creds: Credentials): Promise<{ token: string; userId: string } | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/auth/login`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${creds.userName}:${creds.password}`)}` },
    });
    const token = r.headers.get("X-Tidepool-Session-Token");
    const userId = r.ok ? (await r.json())?.userid : null;
    return token && userId ? { token, userId } : null;
  } catch {
    return null;
  }
}

// The account's own CGM summary (GET /v1/summaries/cgm/{userId}); null until one exists.
async function ownCgmSummary(
  creds: Credentials,
  session: { token: string; userId: string }
): Promise<{ firstData: Date | null; outdated: boolean } | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/v1/summaries/cgm/${session.userId}`, {
      headers: { "X-Tidepool-Session-Token": session.token, Accept: "application/json" },
    });
    if (!r.ok) return null;
    const dates = (await r.json())?.dates;
    if (!dates) return null;
    const outdated =
      dates.hasOutdatedSince != null ||
      (Array.isArray(dates.outdatedReason) && dates.outdatedReason.length > 0);
    return { firstData: dates.firstData ? new Date(dates.firstData) : null, outdated };
  } catch {
    return null;
  }
}

export async function createCGMUseDashboardOffset(
  multiplier: number,
  cgmUse: number,
  tirCounts: Record<string, number>,
  periodLength: number,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      let payload = {
        password: "tidepool",
        birthDate: "2000-01-01",
        fullName: `${key}  ${counter}`,
        tags: [],
        connectDexcom: false,
      };
      let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
      counter++;
      if (patientId) {
        patientIds.push(patientId);
      }
    }
  }

  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);
  let patientCounter = 0;
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      console.log("patientId", patientIds[patientCounter]);
      console.log("tir category", key);
      console.log("end of upload", end2);
      await uploadToCustodial.uploadToRepeatCustodial(
        multiplier,
        start1,
        end1,
        clinicId,
        tirLookup[key].period1.cbgValues,
        cgmUse,
        (tirLookup[key].period1 as TirDataBasic).tirPercent,
        patientIds[patientCounter],
        creds
      );
      await uploadToCustodial.uploadToRepeatCustodial(
        multiplier,
        start2,
        end2,
        clinicId,
        tirLookup[key].period2.cbgValues,
        cgmUse,
        (tirLookup[key].period2 as TirDataBasic).tirPercent,
        patientIds[patientCounter],
        creds
      );

      patientCounter++;
    }
  }
}

export async function createDSAData(key: string, periodLength: number, offsetTimeMinutes: number, creds: Credentials) {
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  await uploadToCustodial.uploadToDSA(
    start1,
    end1,
    tirLookup[key].period1.cbgValues,
    tirLookup[key].period1.cgmUse,
    (tirLookup[key].period1 as TirDataBasic).tirPercent,
    creds
  );
  await uploadToCustodial.uploadToDSA(
    start2,
    end2,
    tirLookup[key].period2.cbgValues,
    tirLookup[key].period2.cgmUse,
    (tirLookup[key].period2 as TirDataBasic).tirPercent,
    creds
  );
}

export async function createSMBGDashboardOffset(
  smbgCounts: Record<string, number>,
  periodLength: number,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials,
  interval: number
) {
  console.log("Creating patients");
  const names: string[] = [];
  for (const key in smbgCounts) for (let i = 0; i < smbgCounts[key]; i++) names.push(`${key}  ${names.length}`);
  const patientIds = await createAndTagPatients(names, clinicId, tagId, creds);

  // Align to midnight UTC to ensure consistent day counts
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  // One job per patient, in creation order (patientIds[i] belongs to the i-th key instance).
  const jobs: { key: string; patientId: string }[] = [];
  let patientCounter = 0;
  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
      const patientId = patientIds[patientCounter++];
      if (patientId) jobs.push({ key, patientId });
    }
  }

  const pollToken = await sortOrderLogin(creds);
  await seedRunPool(jobs, SEED_POOL_CONCURRENCY, ({ key, patientId }) =>
    seedSMBGUploadAndConfirm(
      `${key} | ${patientId}`,
      patientId,
      async () => {
        await uploadToCustodial.uploadSMBGToCustodial(
          start1, end1, clinicId, smbgLookup[key][0][0], smbgLookup[key][0][1], patientId, creds, interval
        );
        await uploadToCustodial.uploadSMBGToCustodial(
          start2, end2, clinicId, smbgLookup[key][1][0], smbgLookup[key][1][1], patientId, creds, interval
        );
      },
      // The dashboard reads the current period: readings/day x days, exactly (data is UTC-day aligned).
      smbgLookup[key][1][1] * periodLength,
      `${periodLength}d`,
      clinicId,
      creds,
      pollToken
    )
  );
}

export async function createLowAndHighSMBGDashboardOffset(
  smbgCounts: Record<string, number>,
  periodLength: number,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  console.log("Creating patients");
  const names: string[] = [];
  for (const key in smbgCounts) for (let i = 0; i < smbgCounts[key]; i++) names.push(`${key}  ${names.length}`);
  const patientIds = await createAndTagPatients(names, clinicId, tagId, creds);

  // Align to midnight UTC (like createSMBGDashboardOffset) so the summary's period window lines up
  // with the uploaded days and the expected record count below is exact.
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  const jobs: { key: string; patientId: string }[] = [];
  let patientCounter = 0;
  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
      const patientId = patientIds[patientCounter++];
      if (patientId) jobs.push({ key, patientId });
    }
  }

  const pollToken = await sortOrderLogin(creds);
  await seedRunPool(jobs, SEED_POOL_CONCURRENCY, ({ key, patientId }) => {
    const [low, high] = smbgLowAndHighLookup[key][1];
    // uploadLowAndHighSMBGToCustodial substitutes one in-range reading for a zero count.
    const perDay = (low || 1) + (high || 1);
    // Patients above SMBG_PARTIAL_OK_PER_DAY ("100 low, 100 high" = 200/day, 6000 records per 30-day
    // period, sent as one POST per period) never ingest completely on qa2: on 2026-12-11 they ended
    // at 2586 and 4215 of 6000 even after four delete-and-re-upload rounds, with counts swinging
    // between rounds. The dashboards7 check still passes on that partial data, because the Lows and
    // Highs columns showed 100 / 100, i.e. a per-day figure that does not depend on how many days
    // landed. So for these patients we wait for the count to settle and accept it instead of
    // retrying (retries doubled the run time without ever completing). Chunked uploads are the
    // likely real fix and are tracked separately.
    const retry = perDay <= SMBG_PARTIAL_OK_PER_DAY;
    return seedSMBGUploadAndConfirm(
      `${key} | ${patientId}`,
      patientId,
      async () => {
        await uploadToCustodial.uploadLowAndHighSMBGToCustodial(
          start1, end1, clinicId, smbgLowAndHighLookup[key][0][0], smbgLowAndHighLookup[key][0][1], patientId, creds
        );
        await uploadToCustodial.uploadLowAndHighSMBGToCustodial(
          start2, end2, clinicId, low, high, patientId, creds
        );
      },
      perDay * periodLength,
      `${periodLength}d`,
      clinicId,
      creds,
      pollToken,
      retry
    );
  });
}

export async function createSourceDashboard(clinicId: string, creds: Credentials) {
  let patientIds = [];
  console.log("Creating source patients");
  let counter = 0;
  let payloads = [
    {
      password: "tidepool",
      birthDate: "2024-04-05",
      fullName: "real duplicate source",
      mrn: "REALDUPLICATESOURCETAG1",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "duplicate 1",
      mrn: "DUPLICATE1ASOURCE",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "duplicate 1",
      mrn: "DUPLICATE1BSOURCE",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2002-01-01",
      fullName: "duplicate mrn only source",
      mrn: "DUPLICATENAMEONLYTAG1TAG2",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "source 1",
      mrn: "SOURCE1",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "source 2",
      mrn: "SOURCE2",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "source 3",
      mrn: "SOURCE3",
      tags: [],
      connectDexcom: false,
    },
  ];

  for (let i = 0; i < payloads.length; i++) {
    let payload = payloads[i];
    let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
    counter++;
    if (patientId) {
      patientIds.push(patientId);
    }
  }
  await utils.sleep(20000);

  await uploadToCustodial.uploadMedtronicToCustodial(clinicId, patientIds[0], creds);
}

export async function createTargetDashboard(clinicId: string, creds: Credentials) {
  let patientIds = [];
  console.log("Creating target patients");
  let counter = 0;
  let payloads = [
    {
      password: "tidepool",
      birthDate: "2024-04-05",
      fullName: "real duplicate target",
      mrn: "REALDUPLICATESOURCETAG3",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "duplicate 2",
      mrn: "DUPLICATE2",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "duplicate 2",
      mrn: "DUPLICATE1",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2001-01-01",
      fullName: "duplicate mrn only target",
      mrn: "MRNONLY",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "target 1",
      mrn: "TARGET1TAG1",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "target 2",
      mrn: "TARGET2TAG3",
      tags: [],
      connectDexcom: false,
    },
    {
      password: "tidepool",
      birthDate: "2000-01-01",
      fullName: "target 3",
      mrn: "TARGET3",
      tags: [],
      connectDexcom: false,
    },
  ];

  for (let i = 0; i < payloads.length; i++) {
    let payload = payloads[i];
    let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
    counter++;
    if (patientId) {
      patientIds.push(patientId);
    }
  }
  await utils.sleep(20000);

  await uploadToCustodial.uploadMedtronicToCustodial(clinicId, patientIds[0], creds);
}

export async function createDeviceIdDashboardOffset(
  periodLength: number,
  offsetTimeMinutes: number,
  patientName: string,
  clinicId: string,
  tagId: string,
  creds: Credentials
) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;

  let payload = {
    password: "tidepool",
    birthDate: "2000-01-01",
    fullName: patientName,
    tags: [],
    connectDexcom: false,
  };
  let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
  counter++;
  if (patientId) {
    patientIds.push(patientId);
  }

  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);
  let patientCounter = 0;
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  const end_ = new Date(Date.now() - (offsetTimeMinutes - 1) * 60000);
  const start2_ = new Date(end_.getTime() - 1440 * periodLength * 60000);
  const end2_ = new Date(end_.getTime());
  const start1_ = new Date(end_.getTime() - 1440 * 2 * periodLength * 60000);
  const end1_ = new Date(end_.getTime() - 1440 * periodLength * 60000);

  console.log("patientId", patientIds[patientCounter]);

  console.log("end of upload", end2);
  await uploadToCustodial.uploadToDeviceIdCustodial(
    1,
    start1,
    end1,
    clinicId,
    tirLookup2["Low"].period1.cbgValues,
    tirLookup2["Low"].period1.cgmUse,
    (tirLookup2["Low"].period1 as TirDataBasic).tirPercent,
    patientIds[patientCounter],
    creds
  );
  await uploadToCustodial.uploadToDeviceIdCustodial(
    1,
    start2,
    end2,
    clinicId,
    tirLookup2["Low"].period2.cbgValues,
    tirLookup2["Low"].period1.cgmUse,
    (tirLookup2["Low"].period2 as TirDataBasic).tirPercent,
    patientIds[patientCounter],
    creds
  );

  console.log("patientId", patientIds[patientCounter]);

  console.log("end of upload", end2);
  await uploadToCustodial.uploadToDeviceIdCustodial(
    2,
    start1_,
    end1_,
    clinicId,
    tirLookup2["High"].period1.cbgValues,
    tirLookup2["High"].period1.cgmUse,
    (tirLookup2["High"].period1 as TirDataBasic).tirPercent,
    patientIds[patientCounter],
    creds
  );
  await uploadToCustodial.uploadToDeviceIdCustodial(
    2,
    start2_,
    end2_,
    clinicId,
    tirLookup2["High"].period2.cbgValues,
    tirLookup2["High"].period1.cgmUse,
    (tirLookup2["High"].period2 as TirDataBasic).tirPercent,
    patientIds[patientCounter],
    creds
  );
}

export async function createDashboardSampleInterval(
  timeInSeconds: number[],
  sampleIntervals: number[],
  dayOffset: number,
  clinicId: string,
  tagId: string,
  creds: Credentials,
  patientName: string
) {
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;

  let payload = {
    password: "tidepool",
    birthDate: "2000-01-01",
    fullName: `sampleInterval ${patientName}`,
    tags: [],
    connectDexcom: false,
  };
  let patientId = await createPatient.createPatient<typeof payload>(creds, clinicId, payload);
  counter++;
  if (patientId) {
    patientIds.push(patientId);
  }

  let tagResult = addTag.addTag(creds, clinicId, patientIds, tagId);
  await utils.sleep(20000);
  let patientCounter = 0;
  const start = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  start.setDate(start.getDate() - dayOffset);
  start.setHours(0, 0, 0, 0);

  console.log("patientId", patientIds[patientCounter]);

  await uploadToCustodial.uploadToCustodialSampleInterval(
    start,
    timeInSeconds,
    sampleIntervals,
    patientIds[patientCounter],
    creds
  );
}

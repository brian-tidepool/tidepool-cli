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

  // Anchor the end of period2 at UTC midnight (as createSMBGDashboardOffset does) so every
  // uploaded day is a whole UTC day. Without this the end is an arbitrary wall-clock time,
  // making the first/last days partial; the dashboard buckets by UTC day, so those partial
  // days make the day-bucketed percentages wobble around category thresholds and the same
  // scenario can land in different dashboard sections from one run to the next. Computed
  // once here so every patient shares the exact same (midnight-aligned) day boundaries.
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);

  for (const key in tirCounts) {
    for (let i = 0; i < tirCounts[key]; i++) {
      const period1 = tirLookup[key].period1 as TirData4;
      const period2 = tirLookup[key].period2 as TirData4;

      // Each period spans as many days as its cbgCounts has subarrays; period1 ends
      // where period2 begins so the two windows are adjacent.
      const period1Days = period1.cbgCounts.length;
      const period2Days = period2.cbgCounts.length;
      const end2 = new Date(end.getTime());
      const start2 = new Date(end2.getTime() - 1440 * period2Days * 60000);
      const end1 = new Date(start2.getTime());
      const start1 = new Date(end1.getTime() - 1440 * period1Days * 60000);

      console.log("patientId", patientIds[patientCounter]);
      console.log("tir category", key);
      console.log("end of upload", end2);

      await uploadToCustodial.uploadToCustodialPerDay(
        start1,
        end1,
        clinicId,
        period1.cbgValues,
        period1.cgmUse,
        period1.cbgCounts,
        patientIds[patientCounter],
        creds
      );
      await uploadToCustodial.uploadToCustodialPerDay(
        start2,
        end2,
        clinicId,
        period2.cbgValues,
        period2.cgmUse,
        period2.cbgCounts,
        patientIds[patientCounter],
        creds
      );
      patientCounter++;
    }
  }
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
      const dropPct = sortOrderLerp(24, 16, rank, count);
      const d = Math.round((dropPct / 100) * 288);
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
): Promise<{ firstData: Date | null; outdated: boolean } | null> {
  try {
    const r = await fetch(`${creds.baseUrl}/v1/clinics/${clinicId}/patients/${patientId}`, {
      headers: { "X-Tidepool-Session-Token": token, Accept: "application/json" },
    });
    if (!r.ok) return null;
    const p: any = await r.json();
    const dates = p?.summary?.cgmStats?.dates;
    if (!dates) return null; // no summary computed yet -> treat as still calculating
    const firstData = dates.firstData ? new Date(dates.firstData) : null;
    // A summary pending (re)calculation after an upload is "outdated" until the worker finishes.
    // We must NOT re-upload while it is outdated (the data may just not be reflected yet); we only
    // re-upload once the summary has FINISHED calculating but is still incomplete (records dropped).
    const outdated =
      dates.hasOutdatedSince === true ||
      (Array.isArray(dates.outdatedReason) && dates.outdatedReason.length > 0);
    return { firstData, outdated };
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
  // "Complete" = the summary's firstData reaches back at least (totalDays - 1) days.
  const completeBefore = new Date(end2.getTime() - 1440 * (totalDays - 1) * 60000).getTime();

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
  for (let poll = 0; poll < maxPolls && !complete; poll++) {
    await utils.sleep(SORT_ORDER_POLL_INTERVAL_MS);
    const s = await sortOrderPatientSummary(creds, clinicId, p.patientId, pollToken);
    if (!s) continue; // no summary yet -> keep waiting
    if (s.firstData && s.firstData.getTime() <= completeBefore) {
      complete = true;
      break;
    }
    if (s.outdated) continue; // still (re)calculating -> wait, don't re-upload
    if (reuploads >= maxReuploads) break;
    reuploads++;
    console.log(`  re-uploading ${p.fullName} (${reuploads}/${maxReuploads}) — summary settled but incomplete`);
    await uploadOnce();
  }
  console.log(complete ? `  ✓ ${p.fullName} data complete` : `  ⚠ ${p.fullName} STILL incomplete`);
}

// Run `worker` over `items` with a fixed-size parallel pool: each of `concurrency` workers pulls the
// next item until the list is drained. Used so several patients upload+confirm at once.
async function seedRunPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = nextIndex++;
      if (i >= items.length) break;
      await worker(items[i]);
    }
  });
  await Promise.all(workers);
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
  for (const p of seedPatients) {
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
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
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
  
  // Align to midnight UTC to ensure consistent day counts
  const end = new Date(Date.now() - offsetTimeMinutes * 60000);
  end.setUTCHours(0, 0, 0, 0);
  
  const start2 = new Date(end.getTime() - 1440 * periodLength * 60000);
  const end2 = new Date(end.getTime());
  const start1 = new Date(end.getTime() - 1440 * 2 * periodLength * 60000);
  const end1 = new Date(end.getTime() - 1440 * periodLength * 60000);

  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
      console.log("patientId", patientIds[patientCounter]);
      console.log(end);
      console.log(end2);
      await uploadToCustodial.uploadSMBGToCustodial(
        start1,
        end1,
        clinicId,
        smbgLookup[key][0][0],
        smbgLookup[key][0][1],
        patientIds[patientCounter],
        creds,
        interval
      );
      await uploadToCustodial.uploadSMBGToCustodial(
        start2,
        end2,
        clinicId,
        smbgLookup[key][1][0],
        smbgLookup[key][1][1],
        patientIds[patientCounter],
        creds,
        interval
      );
      patientCounter++;
    }
  }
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
  let patientIds = [];
  console.log("Creating patients");
  let counter = 0;
  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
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

  for (const key in smbgCounts) {
    for (let i = 0; i < smbgCounts[key]; i++) {
      console.log("patientId", patientIds[patientCounter]);
      console.log(end);
      console.log(end2);
      await uploadToCustodial.uploadLowAndHighSMBGToCustodial(
        start1,
        end1,
        clinicId,
        smbgLowAndHighLookup[key][0][0],
        smbgLowAndHighLookup[key][0][1],
        patientIds[patientCounter],
        creds
      );
      await uploadToCustodial.uploadLowAndHighSMBGToCustodial(
        start2,
        end2,
        clinicId,
        smbgLowAndHighLookup[key][1][0],
        smbgLowAndHighLookup[key][1][1],
        patientIds[patientCounter],
        creds
      );
      patientCounter++;
    }
  }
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

import * as cbgPayload from "./cbgPayload.js";
import * as smbgPayload from "./smbgPayload.js";
import {
  authenticateAndUploadData,
  authenticateAndUploadDataDSA,
  UploadDataSet,
  UploadPostDataPayload,
} from "./authAndUploader.js";
import * as utils from "./Utils.js";
import * as jsonTimeShifter from "./jsonTimeShifter.js";
import { Credentials } from "./credentials.js";
import { BoundedAverageOptions } from "./smbgPayload.js";
import { time } from "console";

export async function uploadToCustodial(
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  tirPercent: number,
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);
  const percentages = utils.calculatePercentageRoundUp(tirPercent, usage.roundedDown);
  const cbgCounts = [percentages.roundedUp, percentages.remainder];
  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues);
  const temp = cbgPayloadValues[0];
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadToRepeatCustodial(
  multiplier: number,
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  tirPercent: number,
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);
  const percentages = utils.calculatePercentageRoundUp(tirPercent, usage.roundedDown);
  const cbgCounts = [percentages.roundedUp, percentages.remainder];
  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues);
  const temp = cbgPayloadValues[0];
  const cbgRepeat = repeatArray(cbgPayloadValues, multiplier);
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgRepeat as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadSMBGToCustodial(
  start: Date,
  end: Date,
  clinicIdParam: string,
  smbgAverage: number,
  smbgReadingsPerDay: number,
  userIdParam: string,
  credentials: Credentials,
  interval: number
) {
  const increment = 5; // 5 minute intervals
  
  // Generate values for readings per day (will be distributed across each day by resizeAndAdd3D)
  const fullSmbgValues = smbgPayload.generateExactAverageBounded(smbgReadingsPerDay, smbgAverage);

  const smbgPayloadValues = await smbgPayload.smbgPayload(start, end, increment, fullSmbgValues);
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    smbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadLowAndHighSMBGToCustodial(
  start: Date,
  end: Date,
  clinicIdParam: string,
  smbgLowReadingsPerDay: number,
  smbgHighReadingsPerDay: number,
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals

  const lowOptions: BoundedAverageOptions = {
    minVal: 1.0,
    maxVal: 2.9,
  };
  const highOptions: BoundedAverageOptions = {
    minVal: 14.0,
    maxVal: 19.0,
  };
  const options: BoundedAverageOptions = {
    minVal: 3.0,
    maxVal: 19.0,
  };
  let fullSmbgValuesHigh: number[];
  let fullSmbgValuesLow: number[];
  if (smbgLowReadingsPerDay == 0) {
    fullSmbgValuesLow = smbgPayload.generateExactAverageBounded(1, 11.0, options);
  } else {
    fullSmbgValuesLow = smbgPayload.generateExactAverageBounded(smbgLowReadingsPerDay, 1.5, lowOptions);
  }
  if (smbgHighReadingsPerDay == 0) {
    fullSmbgValuesHigh = smbgPayload.generateExactAverageBounded(1, 11.0, options);
  } else {
    fullSmbgValuesHigh = smbgPayload.generateExactAverageBounded(smbgHighReadingsPerDay, 16.5, highOptions);
  }
  const fullSmbgValues = fullSmbgValuesHigh.concat(fullSmbgValuesLow);
  const smbgPayloadValues = await smbgPayload.smbgPayload(start, end, increment, fullSmbgValues);
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    smbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadToDSA(
  start: Date,
  end: Date,
  cbgValues: number[],
  cgmUse: number,
  tirPercent: number,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);
  const percentages = utils.calculatePercentageRoundUp(tirPercent, usage.roundedDown);
  const cbgCounts = [percentages.roundedUp, percentages.remainder];
  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues);
  const temp = cbgPayloadValues[0];
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadDataDSA(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

/**
 * Per-day variant of {@link uploadToDSA}: upload whole-day CBG data (one counts sub-array per day,
 * indexed by cbgValues) to the DSA (personal) account the credentials log into. Same payload
 * mechanism as {@link uploadToCustodialPerDay}, so placement on the TIDE dashboard is deterministic.
 */
export async function uploadToDSAPerDay(
  start: Date,
  end: Date,
  cbgValues: number[],
  cbgCountsPerDay: number[][],
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const cbgPayloadValues = await cbgPayload.cbgPayloadPerDay(start, end, increment, cbgValues, cbgCountsPerDay);
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  const result = await authenticateAndUploadDataDSA(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadMedtronicToCustodial(clinicIdParam: string, userIdParam: string, credentials: Credentials) {
  const cbgPayloadValues = (await jsonTimeShifter.shiftJsonFile(
    "./dist/data/medtronic.json",
    7,
    "shifted.json"
  )) as UploadPostDataPayload;
  const temp = Array.isArray(cbgPayloadValues) ? cbgPayloadValues[0] : cbgPayloadValues;
  const { default: dataSet } = await import("../data/medtronic_dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

function repeatArray<T>(arr: T[], n: number): T[] {
  return Array.from({ length: n }, () => arr).flat();
}

export async function uploadToDeviceIdCustodial(
  deviceId: number,
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  tirPercent: number,
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);
  const percentages = utils.calculatePercentageRoundUp(tirPercent, usage.roundedDown);
  const cbgCounts = [percentages.roundedUp, percentages.remainder];
  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues, deviceId);
  const temp = cbgPayloadValues[0];
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });
  let dataSet2 = structuredClone(dataSet);
  dataSet2["deviceId"] = dataSet["deviceId"] + deviceId.toString();
  console.log(dataSet2["deviceId"]);
  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet2 as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadToCustodialSampleInterval(
  start: Date,
  timeInSeconds: number[],
  sampleIntervals: number[],
  userIdParam: string,
  credentials: Credentials
) {
  const cbgPayloadValues = await cbgPayload.cbgPayloadSampleInterval(start, timeInSeconds, sampleIntervals);

  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadToCustodial2(
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  tirPercent1: number,
  tirPercent2: number,
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);
  const percentages1 = utils.calculatePercentageRoundUp(tirPercent1, usage.roundedDown);
  const percentages2 = utils.calculatePercentageRoundUp(tirPercent2, percentages1.remainder);
  const cbgCounts = [percentages1.roundedUp, percentages2.roundedUp, percentages2.remainder];
  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues);
  const temp = cbgPayloadValues[0];
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

export async function uploadToCustodial3(
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  cbgCounts: number[],
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals
  const usage = utils.calculatePercentageRoundDown(cgmUse);

  const fullCbgValues = cbgPayload.duplicateEntries(cbgValues, cbgCounts);

  const cbgPayloadValues = await cbgPayload.cbgPayload(start, end, increment, fullCbgValues);
  const temp = cbgPayloadValues[0];
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  interface POSTResponse {}

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
    // The result variable now contains the response data
  } else {
    console.log("Failed to create post");
  }
}

/**
 * Like {@link uploadToCustodial3}, but `cbgCountsPerDay` is a 2D array describing each
 * day individually: one subarray per day, each indexed by `cbgValues` (typically summing
 * to 288 readings/day at 5-minute intervals). The number of days uploaded is simply
 * `cbgCountsPerDay.length`, so this works for any period length (see
 * {@link cbgPayload.cbgPayloadPerDay}).
 */
export async function uploadToCustodialPerDay(
  start: Date,
  end: Date,
  clinicIdParam: string,
  cbgValues: number[],
  cgmUse: number,
  cbgCountsPerDay: number[][],
  userIdParam: string,
  credentials: Credentials
) {
  const increment = 5; // 5 minute intervals

  const cbgPayloadValues = await cbgPayload.cbgPayloadPerDay(start, end, increment, cbgValues, cbgCountsPerDay);
  const { default: dataSet } = await import("../data/dataset.json", {
    with: { type: "json" },
  });

  const result = await authenticateAndUploadData(
    credentials,
    cbgPayloadValues as UploadPostDataPayload,
    dataSet as UploadDataSet,
    userIdParam
  );

  if (result) {
    console.log("Successfully created post with ID:", result);
  } else {
    console.log("Failed to create post");
  }
}

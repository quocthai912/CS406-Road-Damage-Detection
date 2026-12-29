import { test, expect } from "@playwright/test";
import { clock, frameIndex, markerRuns } from "../src/video/timeline";

test("VFR presentation intervals include their start and exclude the following PTS", () => {
  const timestamps = [0, 0.125, 0.25, 0.2708333333, 0.3125, 0.5];
  expect(
    [0, 0.122, 0.125, 0.238, 0.269, 0.270833, 0.31, 0.499, 0.5, 0.625].map(
      (time) => frameIndex(timestamps, time),
    ),
  ).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 5, 5]);
  expect(frameIndex([0], 1)).toBe(0);
  expect(clock(3659.9)).toBe("01:00:59");
});

test("timeline groups consecutive detected frames using media time including the final frame", () => {
  const timestamps = [0, 0.125, 0.25, 0.3125, 0.5];
  expect(markerRuns({ timestamps, markers: [0, 1, 3, 4] }, 0.625)).toEqual([
    [0, 0.25],
    [0.3125, 0.625],
  ]);
  expect(markerRuns({ timestamps, markers: [] }, 0.625)).toEqual([]);
});

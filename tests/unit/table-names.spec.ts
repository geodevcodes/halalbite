import { expect, test } from "@playwright/test";
import { nextTableNames } from "@/lib/manager/table-names";

test("new tables are numbered on from the last numbered one", () => {
  expect(nextTableNames(["T 1", "T 2", "T 3", "T 4"], 3)).toEqual(["T 5", "T 6", "T 7"]);
  expect(nextTableNames(["T 4", "Garden 9", "VIP"], 2)).toEqual(["Garden 10", "Garden 11"]);
  expect(nextTableNames(["A09"], 2)).toEqual(["A10", "A11"]);
  expect(nextTableNames(["9"], 1)).toEqual(["10"]);
});

test("names that are taken are skipped, and an empty restaurant starts at one", () => {
  expect(nextTableNames(["t 6", "T 7", "T 5"], 2)).toEqual(["T 8", "T 9"]);
  expect(nextTableNames([], 2)).toEqual(["T 1", "T 2"]);
  expect(nextTableNames(["VIP"], 1)).toEqual(["T 1"]);
  expect(nextTableNames(["T 1"], 0)).toEqual([]);
});

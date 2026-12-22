import { AssignmentMode, ChoreStatus, Effort, Priority, RecurrenceFrequency } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  ASSIGNMENT_MODE_OPTIONS,
  assignmentModeLabel,
  EFFORT_OPTIONS,
  effortLabel,
  PRIORITY_OPTIONS,
  priorityLabel,
  RECURRENCE_OPTIONS,
  recurrenceLabel,
  STATUS_OPTIONS,
  statusLabel,
} from "@/lib/chore/labels";
import { ASSIGNMENT_MODES, EFFORTS, PRIORITIES, RECURRENCES } from "@/lib/chore/validation";

// The option lists here, the accepted values in validation.ts and the Prisma
// enums are three separate lists of the same thing. If one gains a value the
// others don't, a form offers something the server refuses, or a chore shows
// a raw enum value instead of its label. These keep them in step.
const values = (options: readonly { value: string }[]) => options.map((option) => option.value);

describe("chore enum options", () => {
  it("list exactly the values validation accepts, in the same order", () => {
    expect(values(PRIORITY_OPTIONS)).toEqual([...PRIORITIES]);
    expect(values(EFFORT_OPTIONS)).toEqual([...EFFORTS]);
    expect(values(RECURRENCE_OPTIONS)).toEqual([...RECURRENCES]);
    expect(values(ASSIGNMENT_MODE_OPTIONS)).toEqual([...ASSIGNMENT_MODES]);
  });

  it("cover every value of the Prisma enums", () => {
    expect(values(PRIORITY_OPTIONS).sort()).toEqual(Object.values(Priority).sort());
    expect(values(EFFORT_OPTIONS).sort()).toEqual(Object.values(Effort).sort());
    expect(values(RECURRENCE_OPTIONS).sort()).toEqual(Object.values(RecurrenceFrequency).sort());
    expect(values(ASSIGNMENT_MODE_OPTIONS).sort()).toEqual(Object.values(AssignmentMode).sort());
    expect(values(STATUS_OPTIONS).sort()).toEqual(Object.values(ChoreStatus).sort());
  });

  it("give every value a non-empty label of its own", () => {
    const lists = [
      PRIORITY_OPTIONS,
      EFFORT_OPTIONS,
      RECURRENCE_OPTIONS,
      ASSIGNMENT_MODE_OPTIONS,
      STATUS_OPTIONS,
    ];
    for (const options of lists) {
      const labels = options.map((option) => option.label);
      expect(labels.every((label) => label.trim().length > 0)).toBe(true);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });
});

describe("label helpers", () => {
  it("return the option's label", () => {
    expect(priorityLabel("urgent")).toBe("Urgent");
    expect(effortLabel("small")).toBe("Small");
    expect(statusLabel("skipped")).toBe("Skipped");
    expect(assignmentModeLabel("claim")).toBe("Claim — anyone can claim it");
  });

  it("describe a repeat, and nothing for a one-off chore", () => {
    expect(recurrenceLabel("daily")).toBe("Repeats daily");
    expect(recurrenceLabel("weekly")).toBe("Repeats weekly");
    expect(recurrenceLabel("monthly")).toBe("Repeats monthly");
    expect(recurrenceLabel("none")).toBeNull();
  });
});

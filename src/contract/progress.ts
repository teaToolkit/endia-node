import type { Timestamp } from "./common.js";

/** What a machine has reported about its work, as `GET /v1/machines` and the machine's other records carry it. The counts are in whatever the caller counts, such as files or tests. */
export interface MachineProgress {
	/** What the work is doing now, in the caller's words; null when none is given, and always null for a machine of a fleet, whose fleet holds the stage. */
	readonly stage: string | null;
	/** The amount of work the machine has done, or null when it reports none. */
	readonly progress: number | null;
	/** The total amount of work the machine has, or null when it reports none. */
	readonly workload: number | null;
	/** When a caller last changed these values. */
	readonly updated: Timestamp;
}

/** Where a fleet's total workload is held: `fleet`, a workload set on the fleet, or `machines`, the sum of workloads set on its machines. */
export type WorkloadHolder = "fleet" | "machines";

/**
 * What a fleet shows of its work, which the service works out each time it is read. `done` is the sum of the progress of its machines,
 * leaving out machines that report 0 of 0. The percentage is `done` * 100 / `total`, rounded down and at most 100; a total of 0 gives none.
 */
export interface FleetProgress {
	/** What the work is doing now, in the caller's words, or null. */
	readonly stage: string | null;
	/** The sum of the machines' progress, or null when no machine reports any. */
	readonly done: number | null;
	/** The total work, or null when none is known: the fleet's workload, or the sum of its machines' workloads. */
	readonly total: number | null;
	/** Where `total` is held, or null when there is no total. */
	readonly workloadOn: WorkloadHolder | null;
	/** Whether a running machine has no workload, so that the total does not yet cover all the work. */
	readonly openEnded: boolean;
	/** The newest change to the fleet's values or any of its machines' values. */
	readonly updated: Timestamp;
}

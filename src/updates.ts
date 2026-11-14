import { purposeBody, type PurposeBody } from "./purposes.js";

/**
 * What a call to `machines.update` changes, as the options of `endia update MACHINE` choose it. An option left out is not sent, and
 * the service leaves that value as it is. At least one of `purpose`, `workload` and `progress` is needed.
 */
export interface MachineUpdateOptions {
	/** The whole new purpose title, in one line of 1 to 200 characters; it replaces the purpose and its detail. An empty string clears the purpose, and with it the progress of the same fleet or machine. */
	readonly purpose?: string;
	/** Markdown notes for the new purpose, at most 65536 bytes in UTF-8: the text of the file `--purpose-file` names. It needs a `purpose` that is not empty; without it the detail stored before is cleared. */
	readonly purposeDetail?: string;
	/** The total amount of work, an integer from 0, or -1 to remove it. A fleet and its machines never both hold one. */
	readonly workload?: number;
	/** The amount of work done, an integer from 0, or -1 to remove it. A machine's -1 removes its workload too. A fleet takes only -1, which removes all its progress. */
	readonly progress?: number;
	/** Cancels the request. */
	readonly signal?: AbortSignal;
}

/** What a call to `fleets.update` changes: the options of a machine's update, and the fleet's stage. At least one of `purpose`, `stage`, `workload` and `progress` is needed. */
export interface FleetUpdateOptions extends MachineUpdateOptions {
	/** What the work is doing now, in the caller's words, 1 to 200 characters without a line break. It starts a new stage: the counts are removed and the stage that ends joins the history. An empty string ends the stage without starting another. Only a fleet takes a stage; the service refuses one on a machine. */
	readonly stage?: string;
}

/** The JSON of `POST .../update`: each member the caller chose, and no other. */
export interface UpdateBody {
	/** A purpose, or null to clear it. */
	readonly purpose?: PurposeBody | null;
	readonly progress?: number;
	readonly workload?: number;
	readonly stage?: string;
}

/**
 * Checks the options of an update and gives its JSON.
 *
 * @param options - What to change.
 * @returns The request body, holding only the members that were given.
 * @throws Error when no option is given, when `purposeDetail` is given without a title, when a title has a line break, a detail is
 * longer than 65536 bytes in UTF-8, or a count is not an integer of -1 or more. Nothing is sent then.
 */
export function updateBody(options: FleetUpdateOptions): UpdateBody {
	const { purpose, purposeDetail, stage, workload, progress } = options;
	if (purpose === undefined && purposeDetail === undefined && stage === undefined && workload === undefined && progress === undefined) {
		throw new Error("An update needs at least one of purpose, stage, workload and progress.");
	}

	if (purpose === undefined && purposeDetail !== undefined) {
		throw new Error("purposeDetail needs purpose.");
	}

	if (purpose === "" && purposeDetail !== undefined) {
		throw new Error("purposeDetail needs a purpose that is not empty; an empty purpose clears it.");
	}

	requireCount("workload", workload);
	requireCount("progress", progress);

	const body: { -readonly [Member in keyof UpdateBody]: UpdateBody[Member] } = {};
	if (purpose !== undefined) {
		body.purpose = purpose === "" ? null : purposeBody(purpose, purposeDetail);
	}

	if (progress !== undefined) {
		body.progress = progress;
	}

	if (workload !== undefined) {
		body.workload = workload;
	}

	if (stage !== undefined) {
		body.stage = stage;
	}

	return body;
}

function requireCount(name: string, value: number | undefined): void {
	if (value !== undefined && (!Number.isInteger(value) || value < -1)) {
		throw new Error(`${name} is an integer of 0 or more, or -1 to remove it; ${String(value)} is neither.`);
	}
}

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { EastIndiaApiError } from "../../src/errors.js";
import type { EastIndiaClient } from "../../src/eastindia-client.js";
import type { FleetProgress, MachineProgress } from "../../src/contract/progress.js";
import { FakeService, type ReceivedRequest } from "../support/fake-service.js";

const updated = "2026-11-14T09:00:00.1234567Z";
const fleetSummary = { name: "nightly", status: "running(2)", configFiles: [], purpose: null, progress: null };

function machineSummary(progress: MachineProgress | null): Record<string, unknown> {
	return { id: "0".repeat(32), name: "nightly-worker-1", fleet: "nightly", service: "worker", index: 1, state: "running", ports: [], purpose: null, purposeSource: null, progress };
}

describe("update and progress", () => {
	let service: FakeService;
	let client: EastIndiaClient;

	beforeEach(async () => {
		service = await FakeService.overHttps();
		client = service.client();
	});

	afterEach(async () => {
		client.close();
		await service.close();
	});

	function onlyRequest(): ReceivedRequest {
		assert.equal(service.requests.length, 1);
		return service.requests[0] as ReceivedRequest;
	}

	// Examples of use

	it("fleetsUpdate_PurposeAndStage_PostsOneJsonBodyAndGivesTheFleetSummary", async () => {
		service.json("POST", "/v1/fleets/nightly/update", 200, { ...fleetSummary, status: "running(1)" });

		const summary = await client.fleets.update("nightly", { purpose: "Nightly UI run", purposeDetail: "# Notes", stage: "Run tests 1/2" });

		const sent = onlyRequest();
		assert.equal(sent.method, "POST");
		assert.equal(sent.url, "/v1/fleets/nightly/update");
		assert.deepEqual(JSON.parse(sent.body.toString("utf8")), { purpose: { title: "Nightly UI run", detail: "# Notes" }, stage: "Run tests 1/2" });
		assert.equal(summary.status, "running(1)");
	});

	it("machinesUpdate_ProgressAndWorkload_PostsThemAndGivesTheMachineSummary", async () => {
		const progress = { progress: 3, workload: 10, updated };
		service.json("POST", "/v1/machines/nightly-worker-1/update", 200, machineSummary(progress));

		const summary = await client.machines.update("nightly-worker-1", { progress: 3, workload: 10 });

		assert.deepEqual(JSON.parse(onlyRequest().body.toString("utf8")), { progress: 3, workload: 10 });
		assert.deepEqual(summary.progress, progress);
	});

	it("update_EmptyPurposeAndMinusOneCounts_AreSentAsNullAndMinusOne", async () => {
		service.json("POST", "/v1/machines/solo/update", 200, machineSummary(null));

		await client.machines.update("solo", { purpose: "", progress: -1, workload: -1 });

		assert.deepEqual(JSON.parse(onlyRequest().body.toString("utf8")), { purpose: null, progress: -1, workload: -1 });
	});

	it("fleetsUpdate_EmptyStage_IsSentAsAnEmptyString", async () => {
		service.json("POST", "/v1/fleets/nightly/update", 200, fleetSummary);

		await client.fleets.update("nightly", { stage: "" });

		assert.deepEqual(JSON.parse(onlyRequest().body.toString("utf8")), { stage: "" });
	});

	it("update_ZeroAndOmittedOptions_ZeroIsSentAndOmittedIsNot", async () => {
		service.json("POST", "/v1/machines/solo/update", 200, machineSummary(null));

		await client.machines.update("solo", { progress: 0 });

		assert.deepEqual(JSON.parse(onlyRequest().body.toString("utf8")), { progress: 0 });
	});

	it("update_NameWithASlash_IsEscapedInTheRoute", async () => {
		service.json("POST", "/v1/fleets/a/b/update", 200, fleetSummary);

		await client.fleets.update("a/b", { progress: -1 });

		assert.equal(onlyRequest().url, "/v1/fleets/a%2Fb/update");
	});

	// Records

	it("list_FleetsInEachOfTheFourProgressCases_CarryTheFiguresTheServiceWorkedOut", async () => {
		const nothing = { ...fleetSummary, name: "a" };
		const progressOnly: FleetProgress = { stage: null, done: 7, total: null, workloadOn: null, openEnded: false, updated };
		const onFleet: FleetProgress = { stage: "Run tests 2/2", done: 7, total: 20, workloadOn: "fleet", openEnded: false, updated };
		const onMachines: FleetProgress = { stage: null, done: 7, total: 12, workloadOn: "machines", openEnded: true, updated };
		service.json("GET", "/v1/fleets", 200, [nothing, { ...fleetSummary, name: "b", progress: progressOnly }, { ...fleetSummary, name: "c", progress: onFleet }, { ...fleetSummary, name: "d", progress: onMachines }]);

		const listed = await client.fleets.list();

		assert.deepEqual(listed.map((fleet) => fleet.progress), [null, progressOnly, onFleet, onMachines]);
	});

	it("list_MachineProgress_IsCarriedWithAndWithoutCounts", async () => {
		const own: MachineProgress = { progress: null, workload: null, updated };
		service.json("GET", "/v1/machines", 200, [machineSummary(null), machineSummary(own)]);

		const [none, stated] = await client.machines.list();

		assert.equal(none?.progress, null);
		assert.deepEqual(stated?.progress, own);
	});

	it("purposeOfAMachine_CarriesItsProgress", async () => {
		const own: MachineProgress = { progress: 2, workload: 5, updated };
		service.json("GET", "/v1/machines/lab-1/purpose", 200, { purpose: null, progress: own, history: [], effective: null, purposeSource: null });

		assert.deepEqual((await client.machines.purpose("lab-1")).progress, own);
	});

	// Refusals

	it("update_WorkloadHeldElsewhere_ThrowsProgressConflictWithTheHolderInItsDetails", async () => {
		const message = "nightly holds the workload; send the machine's progress only";
		service.json("POST", "/v1/fleets/nightly/update", 409, { code: "PROGRESS_CONFLICT", message, fieldPath: "workload", details: { workloadOn: "machines" } });

		await assert.rejects(client.fleets.update("nightly", { workload: 20 }), (error: unknown) => {
			assert.ok(error instanceof EastIndiaApiError);
			assert.equal(error.status, 409);
			assert.equal(error.code, "PROGRESS_CONFLICT");
			assert.equal(error.error?.message, message);
			assert.equal(error.error.details?.["workloadOn"], "machines");
			return true;
		});
	});

	it("machinesUpdate_StageFromAnUntypedCaller_ThrowsInvalidRequestNamingTheStageField", async () => {
		service.json("POST", "/v1/machines/nightly-worker-1/update", 400, { code: "INVALID_REQUEST", message: "The fleet's stage covers its machines.", fieldPath: "stage", details: null });
		const options = { stage: "Run tests" } as Parameters<typeof client.machines.update>[1];

		await assert.rejects(client.machines.update("nightly-worker-1", options), (error: unknown) => {
			assert.ok(error instanceof EastIndiaApiError);
			assert.equal(error.code, "INVALID_REQUEST");
			assert.equal(error.fieldPath, "stage");
			return true;
		});
	});

	// Examples of misuse

	it("update_NoOptionOrACountBelowMinusOne_IsRefusedBeforeAnythingIsSent", async () => {
		await assert.rejects(client.fleets.update("nightly", {}), /at least one/u);
		await assert.rejects(client.machines.update("solo", { progress: -2 }), /progress is an integer/u);
		await assert.rejects(client.machines.update("solo", { workload: 1.5 }), /workload is an integer/u);

		assert.equal(service.requests.length, 0);
	});
});

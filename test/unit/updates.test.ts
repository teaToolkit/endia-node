import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { updateBody } from "../../src/updates.js";

describe("updateBody", () => {
	// Examples of use

	it("OnlyTheOptionsGiven_AreSent", () => {
		assert.deepEqual(updateBody({ stage: "Run tests 1/2" }), { stage: "Run tests 1/2" });
		assert.deepEqual(updateBody({ progress: 0 }), { progress: 0 });
		assert.deepEqual(updateBody({ progress: 3, workload: 10 }), { progress: 3, workload: 10 });
	});

	it("PurposeWithDetail_IsSentAsOneObject_AndWithoutDetailLeavesDetailOut", () => {
		assert.deepEqual(updateBody({ purpose: "Nightly UI run", purposeDetail: "# Notes" }), { purpose: { title: "Nightly UI run", detail: "# Notes" } });
		assert.deepEqual(updateBody({ purpose: "Nightly UI run" }), { purpose: { title: "Nightly UI run" } });
	});

	it("EmptyPurpose_ClearsItWithNull", () => {
		assert.deepEqual(updateBody({ purpose: "" }), { purpose: null });
	});

	it("EmptyStageAndMinusOneCounts_AreSentAsTheyAre", () => {
		assert.deepEqual(updateBody({ stage: "", progress: -1, workload: -1 }), { stage: "", progress: -1, workload: -1 });
	});

	it("SignalIsNotPartOfTheBody", () => {
		assert.deepEqual(updateBody({ progress: 1, signal: new AbortController().signal }), { progress: 1 });
	});

	// Examples of misuse

	it("NoOption_IsRefused", () => {
		assert.throws(() => updateBody({}), /at least one/u);
		assert.throws(() => updateBody({ signal: new AbortController().signal }), /at least one/u);
	});

	it("DetailWithoutATitleOrWithAnEmptyOne_IsRefused", () => {
		assert.throws(() => updateBody({ purposeDetail: "# Notes" }), /purposeDetail needs purpose/u);
		assert.throws(() => updateBody({ purpose: "", purposeDetail: "# Notes" }), /not empty/u);
		assert.throws(() => updateBody({ purposeDetail: "# Notes", progress: 1 }), /purposeDetail needs purpose/u);
	});

	it("CountThatIsNotAnIntegerOfMinusOneOrMore_IsRefused", () => {
		for (const bad of [-2, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
			assert.throws(() => updateBody({ progress: bad }), /progress is an integer/u);
			assert.throws(() => updateBody({ workload: bad }), /workload is an integer/u);
		}
	});

	it("TitleWithALineBreakOrDetailOver64KiB_IsRefused", () => {
		assert.throws(() => updateBody({ purpose: "two\nlines" }), /one line/u);
		assert.throws(() => updateBody({ purpose: "Run", purposeDetail: "x".repeat(65537) }), /65536 bytes/u);
	});
});

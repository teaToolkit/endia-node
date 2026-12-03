import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EastIndiaClient, LocalMachine } from "../../src/index.js";

describe("EastIndiaClient.local", () => {
	it("LocalMachine_IsTheNameTheGuestServiceAnswersTo", () => {
		assert.equal(LocalMachine, "local");
	});

	for (const pipe of ["", "eastindia/guest", "eastindia\\guest", "\\\\.\\pipe\\eastindia_guest", "/eastindia_guest"]) {
		it(`local_PipeName_${JSON.stringify(pipe)}_IsRefused`, () => {
			assert.throws(() => EastIndiaClient.local({ pipe }), /^Error: The pipe name must be a name without '\/' or '\\'/u);
		});
	}

	it("local_WithoutOptions_NeedsNoCertificateFiles", () => {
		EastIndiaClient.local().close();
	});
});

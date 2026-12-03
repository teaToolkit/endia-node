import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { Readable } from "node:stream";
import { create } from "tar";
import type { ExecDetail } from "../../src/contract/execs.js";
import { EastIndiaApiError, EastIndiaConnectionError } from "../../src/errors.js";
import { encodeFrame, FrameStream } from "../../src/exec/exec-frame.js";
import { EastIndiaClient, LocalMachine } from "../../src/index.js";
import { FakeService } from "../support/fake-service.js";

const execId = "9f86d081884c7d659a2feaa0c55ad015";

const finished: ExecDetail = {
	id: execId,
	machine: LocalMachine,
	bootId: "b1",
	cmd: ["whoami"],
	user: null,
	workingDir: null,
	tty: false,
	detached: false,
	processId: 4120,
	started: "2026-11-02T21:00:00.0000000Z",
	running: false,
	exitCode: 0,
	exited: "2026-11-02T21:00:01.0000000Z",
	startError: null,
};

// On Linux a pipe address `\\.\pipe\<name>` is read as the name of a Unix socket in the current folder, so these tests run in a
// folder of their own and the fake service listens on that name. The client's code is the code that opens the Windows pipe.
describe("local client over a pipe address", () => {
	const pipe = `eastindia_guest_test_${String(process.pid)}`;
	const pipePath = `\\\\.\\pipe\\${pipe}`;
	const origin = process.cwd();
	let folder = "";
	let service: FakeService | undefined;
	let client: EastIndiaClient | undefined;

	before(() => {
		folder = mkdtempSync(path.join(tmpdir(), "eastindia-local-"));
		process.chdir(folder);
	});

	after(() => {
		process.chdir(origin);
		rmSync(folder, { recursive: true, force: true });
	});

	afterEach(async () => {
		client?.close();
		await service?.close();
		service = undefined;
		client = undefined;
	});

	it("version_OverTheGuestPipe_IsAnsweredWithoutCertificateOrTls", async () => {
		service = (await FakeService.overSocket(pipePath)).json("GET", "/v1/version", 200, { version: "1.2.3" });
		client = EastIndiaClient.local({ pipe });

		assert.equal((await client.version()).version, "1.2.3");
		assert.equal(service.requests[0]?.headers.host, "localhost");
	});

	it("copyIn_AndCopyOut_StreamTheArchiveThroughThePipe", async () => {
		let uploaded: Buffer = Buffer.alloc(0);
		const tar = await new Promise<Buffer>((resolve, reject) => {
			const chunks: Buffer[] = [];
			create({ cwd: folder, portable: true, gzip: false }, ["."]).on("data", (chunk: Buffer) => chunks.push(chunk)).on("end", () => {
				resolve(Buffer.concat(chunks));
			}).on("error", reject);
		});
		service = (await FakeService.overSocket(pipePath))
			.on("PUT", "/v1/machines/local/archive", (received, response) => {
				uploaded = received.body;
				response.writeHead(200).end();
			})
			.on("GET", "/v1/machines/local/archive", (_received, response) => {
				const stat = { name: "data", size: 0, mode: "directory", mtime: "2026-11-02T21:00:00.0000000Z", linkTarget: null };
				response.writeHead(200, { "Content-Type": "application/x-tar", "X-EastIndia-Path-Stat": Buffer.from(JSON.stringify(stat)).toString("base64") }).end(tar);
			});
		client = EastIndiaClient.local({ pipe });

		await client.archives.write(LocalMachine, "C:\\data", () => Readable.from([tar.subarray(0, 100), tar.subarray(100)]));
		assert.deepEqual(uploaded, tar);
		assert.equal(service.requests[0]?.url, "/v1/machines/local/archive?path=C%3A%5Cdata");

		const read = await client.archives.read(LocalMachine, "C:\\data");
		const chunks: Buffer[] = [];
		for await (const chunk of read.archive) {
			chunks.push(chunk as Buffer);
		}

		assert.deepEqual(Buffer.concat(chunks), tar);
	});

	it("run_OverTheGuestPipe_AttachedExecArrivesOverWebSocket", async () => {
		service = (await FakeService.overSocket(pipePath))
			.json("POST", "/v1/machines/local/exec", 201, { id: execId })
			.json("GET", `/v1/execs/${execId}`, 200, finished)
			.onSocket(`/v1/execs/${execId}/start`, (socket) => {
				socket.send(encodeFrame(FrameStream.stdout, Buffer.from("nt authority\\system\r\n")));
				socket.close(1000);
			});
		client = EastIndiaClient.local({ pipe });

		const result = await client.execs.run(LocalMachine, { cmd: ["whoami"] });

		assert.equal(result.exitCode, 0);
		assert.equal(result.stdout, "nt authority\\system\r\n");
	});

	it("images_RefusedByTheGuest_IsAnApiErrorWithActionUnsupported", async () => {
		service = (await FakeService.overSocket(pipePath)).json("GET", "/v1/images", 400, { code: "ACTION_UNSUPPORTED", message: "A machine cannot list images.", fieldPath: null, details: null });
		client = EastIndiaClient.local({ pipe });

		await assert.rejects(client.images.list(), (error: unknown) => error instanceof EastIndiaApiError && error.status === 400 && error.code === "ACTION_UNSUPPORTED");
	});

	it("version_WhenNoPipeExists_IsAnUnreachableConnectionErrorNamingThePipe", async () => {
		client = EastIndiaClient.local({ pipe: `${pipe}_missing`, requestRetries: 0 });

		await assert.rejects(client.version(), (error: unknown) => {
			assert.ok(error instanceof EastIndiaConnectionError);
			assert.equal(error.failure, "unreachable");
			assert.equal(error.message, `Cannot connect to the EastIndia service at \\\\.\\pipe\\${pipe}_missing. Is the service running?`);
			return true;
		});
	});
});

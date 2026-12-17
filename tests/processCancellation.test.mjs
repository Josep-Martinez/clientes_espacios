import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { waitForChildClose } from "../scripts/lib/processCancellation.mjs";

test("waits for the child to close before reporting SIGINT cancellation", async () => {
  const signals = new EventEmitter();
  const child = new EventEmitter();
  let closed = false;
  let receivedSignal;
  let cancelledSignal;
  child.kill = (signal) => {
    receivedSignal = signal;
    setImmediate(() => {
      closed = true;
      child.emit("close", null, "SIGTERM");
    });
    return true;
  };

  const completion = waitForChildClose(child, {
    signalSource: signals,
    onCancel(signal) {
      cancelledSignal = signal;
    },
  });
  signals.emit("SIGINT");

  await assert.rejects(completion, (error) => {
    assert.equal(error.name, "ProcessCancelledError");
    assert.equal(error.signal, "SIGINT");
    assert.equal(error.exitCode, 130);
    assert.equal(closed, true);
    return true;
  });
  assert.equal(receivedSignal, "SIGTERM");
  assert.equal(cancelledSignal, "SIGINT");
  assert.equal(signals.listenerCount("SIGINT"), 0);
  assert.equal(signals.listenerCount("SIGTERM"), 0);
});

test("returns the child exit status when it finishes without cancellation", async () => {
  const signals = new EventEmitter();
  const child = new EventEmitter();
  child.kill = () => true;

  const completion = waitForChildClose(child, { signalSource: signals });
  child.emit("close", 7, null);

  assert.deepEqual(await completion, { code: 7, signal: null });
  assert.equal(signals.listenerCount("SIGINT"), 0);
  assert.equal(signals.listenerCount("SIGTERM"), 0);
});

test("preserves SIGTERM cancellation with its conventional exit code", async () => {
  const signals = new EventEmitter();
  const child = new EventEmitter();
  child.kill = () => {
    setImmediate(() => child.emit("close", null, "SIGTERM"));
    return true;
  };

  const completion = waitForChildClose(child, { signalSource: signals });
  signals.emit("SIGTERM");

  await assert.rejects(completion, (error) => {
    assert.equal(error.signal, "SIGTERM");
    assert.equal(error.exitCode, 143);
    return true;
  });
});

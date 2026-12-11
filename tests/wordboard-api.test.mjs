import assert from "node:assert/strict";
import test from "node:test";

import {
  createWordSentenceRateLimiter,
  isAllowedWordboardOrigin,
  isUsableWordSentence,
  parseWordSentenceRequest,
  registerWordboardRoutes,
} from "../wordboard-api.js";
import { WORDBOARD_VOCABULARY_SIZE } from "../wordboard-vocabulary.js";

function captureHandler(options) {
  let handler;
  registerWordboardRoutes({
    post(path, value) {
      assert.equal(path, "/api/word-sentence");
      handler = value;
    },
  }, options);
  return handler;
}

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(value) {
      this.statusCode = value;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
  };
}

function request(body, origin = "https://dexterbain.com") {
  return {
    body,
    ip: "203.0.113.10",
    socket: { remoteAddress: "203.0.113.10" },
    get(name) {
      return name.toLowerCase() === "origin" ? origin : undefined;
    },
  };
}

test("production vocabulary imports all 739 exact Wordboard IDs", () => {
  assert.equal(WORDBOARD_VOCABULARY_SIZE, 739);
  const parsed = parseWordSentenceRequest({ wordId: "cogent", avoid: [] });
  assert.deepEqual(parsed?.word, {
    id: "cogent",
    word: "cogent",
    part: "adjective",
    definition: "clear, logical, and convincing",
  });
  assert.equal(parseWordSentenceRequest({ wordId: "not-a-word", avoid: [] }), null);
  assert.equal(parseWordSentenceRequest({ wordId: "cogent", avoid: ["x", "y", "z", "too many"] }), null);
  assert.equal(parseWordSentenceRequest({ wordId: "cogent", avoid: ["x".repeat(241)] }), null);
});

test("sentence validation requires one fresh sentence with the exact word", () => {
  const word = parseWordSentenceRequest({ wordId: "cogent" }).word;
  const prior = "Mina made a cogent argument that convinced the whole class.";
  assert.equal(isUsableWordSentence(prior, word, []), true);
  assert.equal(isUsableWordSentence("Mina made a clear argument.", word, []), false);
  assert.equal(isUsableWordSentence(`${prior} Everyone agreed.`, word, []), false);
  assert.equal(isUsableWordSentence("Mina made a COGENT argument that convinced the whole class!", word, [
    "Mina made a cogent argument that convinced the whole class.",
  ]), false);
});

test("origin checks allow only Wordboard and local development", () => {
  assert.equal(isAllowedWordboardOrigin(undefined), true);
  assert.equal(isAllowedWordboardOrigin("https://dexterbain.com"), true);
  assert.equal(isAllowedWordboardOrigin("https://www.dexterbain.com"), true);
  assert.equal(isAllowedWordboardOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedWordboardOrigin("https://example.com"), false);
});

test("route retries a repeated answer and returns a different fresh sentence", async () => {
  const outputs = [
    "Mina made a cogent argument that convinced the whole class.",
    "The coach gave a cogent explanation, so the new rule finally made sense.",
  ];
  const calls = [];
  const openai = {
    chat: { completions: { async create(input) {
      calls.push(input);
      return { choices: [{ message: { content: outputs[calls.length - 1] } }] };
    } } },
  };
  const handler = captureHandler({
    openai,
    hasApiKey: () => true,
    rateLimiter: { take: () => true },
    model: () => "test-model",
  });
  const res = responseRecorder();
  await handler(request({
    wordId: "cogent",
    avoid: ["Mina made a cogent argument that convinced the whole class."],
  }), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { sentence: outputs[1] });
  assert.equal(res.headers["Cache-Control"], "private, no-store");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, "test-model");
  const retryInput = JSON.parse(calls[1].messages[1].content);
  assert.equal(retryInput.requiredWord, "cogent");
  assert.equal(retryInput.sentencesToAvoid.at(-1), outputs[0]);
});

test("route rejects foreign origins, bad words, and exhausted limits before AI use", async () => {
  let calls = 0;
  const openai = {
    chat: { completions: { async create() {
      calls += 1;
      throw new Error("must not run");
    } } },
  };
  const handler = captureHandler({
    openai,
    hasApiKey: () => true,
    rateLimiter: { take: () => false },
  });

  const foreign = responseRecorder();
  await handler(request({ wordId: "cogent" }, "https://example.com"), foreign);
  assert.equal(foreign.statusCode, 403);

  const badWord = responseRecorder();
  await handler(request({ wordId: "invented" }), badWord);
  assert.equal(badWord.statusCode, 400);

  const limited = responseRecorder();
  await handler(request({ wordId: "cogent" }), limited);
  assert.equal(limited.statusCode, 429);
  assert.equal(calls, 0);
});

test("rate limiter enforces rolling minute and hour limits", () => {
  let time = 1_000_000;
  const limiter = createWordSentenceRateLimiter({
    minuteLimit: 2,
    hourLimit: 3,
    now: () => time,
  });
  assert.equal(limiter.take("student"), true);
  assert.equal(limiter.take("student"), true);
  assert.equal(limiter.take("student"), false);
  time += 60_001;
  assert.equal(limiter.take("student"), true);
  time += 60_001;
  assert.equal(limiter.take("student"), false);
  time += 60 * 60 * 1000;
  assert.equal(limiter.take("student"), true);
});

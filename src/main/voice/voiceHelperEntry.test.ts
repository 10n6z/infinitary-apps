import fs, { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  type RecognizerLogLine,
  type RecognizerRequest,
  type RecognizerResponse,
  WHISPER_MODEL_ID,
} from "@shared/voiceRecognizer";
import { InferenceSession } from "onnxruntime-node";
import { expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";

// Linux arm64's build of the library lists no graphics provider, and without one the helper loads no model.
vi.mock("onnxruntime-node", async (importOriginal) => ({
  ...(await importOriginal<typeof import("onnxruntime-node")>()),
  listSupportedBackends: () => [{ name: "webgpu", bundled: true }],
}));

/** A models folder laid out as the download leaves it, with a few bytes for each weights file. */
function modelsFolder(): string {
  const models = scratchDir("infinitary-voice-helper-entry-");
  const model = join(models, WHISPER_MODEL_ID);
  mkdirSync(join(model, "onnx"), { recursive: true });
  const files = {
    "config.json": { model_type: "whisper" },
    "generation_config.json": {},
    "preprocessor_config.json": {
      feature_extractor_type: "WhisperFeatureExtractor",
      feature_size: 128,
      n_fft: 400,
      sampling_rate: 16_000,
    },
    "tokenizer.json": {
      added_tokens: [],
      normalizer: null,
      pre_tokenizer: null,
      post_processor: null,
      decoder: null,
      model: { type: "BPE", vocab: {}, merges: [] },
    },
    "tokenizer_config.json": { tokenizer_class: "WhisperTokenizer" },
    "onnx/encoder_model_fp16.onnx": "encoder weights",
    "onnx/decoder_model_merged_q4.onnx": "decoder weights",
  };
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(model, name), JSON.stringify(body));
  return models;
}

/** Starts the helper on `models` as the main process does, and answers its reply to `request`. */
async function startAndAsk(
  models: string,
  request: RecognizerRequest,
): Promise<RecognizerResponse> {
  let hear = (_: { data: RecognizerRequest }) => {};
  const answer = new Promise<RecognizerResponse>((resolve) => {
    Object.assign(process, {
      argv: [...process.argv, models],
      parentPort: {
        on: (_: "message", listener: typeof hear) => {
          hear = listener;
        },
        postMessage: (message: RecognizerResponse | RecognizerLogLine) => {
          if (message.type !== "log") resolve(message);
        },
      },
    });
  });
  await import("./voiceHelperEntry");
  hear({ data: request });
  return answer;
}

// The real pipeline library reads the folder; only the sessions it opens, which need the 1.6 GB
// weights and a graphics card, are stood in.
it("#2655: hands the speech library its weights by path and reads none of them into JavaScript memory", async () => {
  const models = modelsFolder();
  const opened = vi.spyOn(fs, "createReadStream");
  const sessions = vi.spyOn(InferenceSession, "create").mockResolvedValue({} as InferenceSession);

  expect(await startAndAsk(models, { id: 1, type: "init" })).toEqual({ id: 1, type: "ready" });

  const onnx = join(models, WHISPER_MODEL_ID, "onnx");
  expect(sessions.mock.calls.map(([weights]) => weights)).toEqual([
    join(onnx, "encoder_model_fp16.onnx"),
    join(onnx, "decoder_model_merged_q4.onnx"),
  ]);
  const read = opened.mock.calls.map(([path]) => basename(String(path)));
  expect(read).toContain("config.json");
  expect(read.filter((name) => name.endsWith(".onnx"))).toEqual([]);
});

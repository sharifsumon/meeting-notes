import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";

/**
 * Records what the bot's browser plays, the way a person in the call hears it. Each bot's Chrome
 * plays into a PulseAudio sink of its own, and ffmpeg records that sink. This doesn't depend on how
 * Meet hands audio to the page, which the in-page WebRTC tap (capture.ts) does.
 */

const run = promisify(execFile);

async function pactl(...args: string[]) {
  const { stdout } = await run("pactl", args, { timeout: 10_000 });
  return stdout.trim();
}

let ready: Promise<boolean> | null = null;

/** Whether PulseAudio can be used, starting a daemon for this user if none is running. Checked once. */
export function pulseAvailable(log: (m: string) => void = console.log): Promise<boolean> {
  ready ??= (async () => {
    try {
      await pactl("info");
      return true;
    } catch {}
    try {
      // No login session on a server: run a daemon of our own that stays up while idle.
      await run("pulseaudio", ["--start", "--exit-idle-time=-1"], { timeout: 15_000 });
      await pactl("info");
      log("Started PulseAudio for recording");
      return true;
    } catch (err) {
      log(`PulseAudio isn't available (${(err as Error).message.split("\n")[0]}); recording the WebRTC tracks in the page`);
      return false;
    }
  })();
  return ready;
}

export type SinkRecorder = {
  /** Pass to Chrome's environment as PULSE_SINK so it plays into this sink. */
  sink: string;
  /** Starts recording the sink; chunks of a WebM/Opus stream go to onChunk in order. */
  start(onChunk: (b64: string) => Promise<void> | void): void;
  /** The loudest sample (0–1) since the last call, or null before anything was measured. */
  takePeak(): number | null;
  /** Stops recording and resolves once ffmpeg has handed over its last chunk. */
  stop(): Promise<void>;
  /** Stops recording and removes the sink. */
  close(): Promise<void>;
};

/** Makes a sink for one bot. Call close() when its call is over. */
export async function createSinkRecorder(log: (m: string) => void): Promise<SinkRecorder> {
  const sink = `mf_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const moduleId = await pactl(
    "load-module",
    "module-null-sink",
    `sink_name=${sink}`,
    "rate=48000",
    "channels=2",
    `sink_properties=device.description=${sink}`,
  );
  let ffmpeg: ChildProcessWithoutNullStreams | null = null;
  let exited: Promise<void> = Promise.resolve();
  let writes: Promise<unknown> = Promise.resolve();
  let peakDb: number | null = null;

  const stop = async () => {
    const proc = ffmpeg;
    if (!proc) return;
    ffmpeg = null;
    if (proc.exitCode === null) {
      // "q" lets ffmpeg finish the file; kill it if it doesn't.
      proc.stdin.end("q");
      const timer = setTimeout(() => proc.kill("SIGKILL"), 5_000);
      await exited;
      clearTimeout(timer);
    }
    await writes.catch(() => {});
  };

  return {
    sink,
    start(onChunk) {
      if (ffmpeg) return;
      // One input, two outputs: the recording, and a level meter that prints the peak to stderr.
      const proc = spawn(
        "ffmpeg",
        [
          "-hide_banner", "-nostats", "-loglevel", "info",
          "-f", "pulse", "-fragment_size", "4096", "-i", `${sink}.monitor`,
          "-map", "0:a", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "64k",
          "-f", "webm", "-cluster_time_limit", "5000", "-flush_packets", "1", "pipe:1",
          "-map", "0:a", "-af", "astats=metadata=1:reset=50,ametadata=mode=print:key=lavfi.astats.Overall.Peak_level",
          "-f", "null", "-",
        ],
        { stdio: ["pipe", "pipe", "pipe"] },
      );
      ffmpeg = proc;
      exited = new Promise((resolve) => proc.once("close", () => resolve()));
      proc.stdout.on("data", (b: Buffer) => {
        const b64 = b.toString("base64");
        writes = writes.then(() => onChunk(b64));
      });
      let tail = "";
      let errors = "";
      proc.stderr.on("data", (b: Buffer) => {
        const lines = (tail + b.toString()).split(/\r?\n/);
        tail = lines.pop() ?? "";
        for (const line of lines) {
          const m = line.match(/Peak_level=(-?[\d.]+|-inf)/);
          if (m) {
            const db = m[1] === "-inf" ? -Infinity : Number(m[1]);
            peakDb = peakDb === null ? db : Math.max(peakDb, db);
          } else if (/error|invalid|failed/i.test(line)) errors = `${errors}${line}\n`.slice(-1_000);
        }
      });
      proc.once("close", (code) => {
        if (ffmpeg === proc) {
          ffmpeg = null;
          log(`System audio recorder stopped early (exit ${code}): ${errors.trim() || "no error output"}`);
        }
      });
    },
    takePeak() {
      const db = peakDb;
      peakDb = null;
      return db === null ? null : db === -Infinity ? 0 : 10 ** (db / 20);
    },
    stop,
    async close() {
      await stop();
      await pactl("unload-module", moduleId).catch((err) => log(`Couldn't remove audio sink ${sink}: ${err}`));
    },
  };
}

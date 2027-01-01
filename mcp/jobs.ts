// Slow work that goes on while the AI does something else. Its id is a handle for the `job` tool.

export interface Progress {
  /** 0 to 1. */
  done: number;
  step: string;
}

export interface Job {
  id: string;
  project: string;
  finished: Promise<void>;
  cancel(): void;
  report(): Record<string, unknown>;
}

type Kind = 'export' | 'transcribe';
type Result = Record<string, unknown>;

const jobs = new Map<string, Job>();
/** One of each kind at a time: both use all of the computer they can get. */
const lines = new Map<Kind, Promise<void>>();

export const allJobs = () => [...jobs.values()];
export const findJob = (id: string) => jobs.get(id);

/** `work` reports its progress, stops when the signal says so, and returns what the finished job tells. */
export function startJob(kind: Kind, project: string, work: (progress: (p: Progress) => void, signal: AbortSignal) => Promise<Result>): Job {
  const stop = new AbortController();
  const ahead = lines.get(kind);
  let state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled' = ahead ? 'waiting' : 'running';
  let now: Progress = { done: 0, step: '' };
  let began = 0; // when the first progress came, without what was done before
  let before = 0;
  let result: Result = {};

  const progress = (p: Progress) => {
    if (p.done > 0 && !began) [began, before] = [Date.now(), p.done];
    now = p;
  };
  const secondsLeft = () => {
    const share = now.done - before;
    return began && share > 0.02 ? { seconds_left: Math.ceil(((Date.now() - began) / 1000 / share) * (1 - now.done)) } : {};
  };
  const run = async () => {
    try {
      stop.signal.throwIfAborted();
      state = 'running';
      result = await work(progress, stop.signal);
      state = 'done';
    } catch (e) {
      state = stop.signal.aborted ? 'cancelled' : 'failed';
      if (state === 'failed') result = { error: (e as Error).message };
    }
  };
  const cancelled = new Promise<unknown>((resolve) => stop.signal.addEventListener('abort', resolve, { once: true }));
  const finished = ahead ? Promise.race([ahead, cancelled]).then(run) : run(); // one that is cancelled while it waits ends at once
  const line = Promise.all([ahead, finished]).then(() => {
    if (lines.get(kind) === line) lines.delete(kind);
  });
  lines.set(kind, line);

  const job: Job = {
    id: `${kind}-${jobs.size + 1}`,
    project,
    finished,
    cancel: () => stop.abort(),
    report: () => ({
      job: job.id,
      project,
      state,
      ...(state === 'waiting' ? { waits_for: `the ${kind} before it` } : {}),
      ...(state === 'running' ? { percent: Math.floor(now.done * 100), step: now.step, ...secondsLeft() } : {}),
      ...result,
    }),
  };
  jobs.set(job.id, job);
  return job;
}

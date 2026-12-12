export function afterPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

export async function yieldTask(signal) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (signal?.aborted) throw signal.reason;
}

export function withTimeout(run, ms, what) {
  const controller = new AbortController();
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${what}が ${ms / 1000} 秒で終わらなかった`);
      controller.abort(error);
      reject(error);
    }, ms);
  });
  const work = Promise.resolve().then(() => run(controller.signal));
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

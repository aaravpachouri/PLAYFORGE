// Bounds the signed-in boot sequence.
//
// Restoring the Supabase session and reading the cloud save are both network
// calls. On a phone either one can stall with no rejection: a tab suspended in
// the background, a connection that never answers, or a token refresh that
// hangs on the browser's auth lock. An unbounded await on that promise leaves
// the "Loading your secure player profile" card on screen forever, with no
// error and no way out. Every boot step is raced against a deadline instead.
export function withTimeout<T>(work: PromiseLike<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(work).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (reason) => { clearTimeout(timer); reject(reason); },
    );
  });
}

export function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

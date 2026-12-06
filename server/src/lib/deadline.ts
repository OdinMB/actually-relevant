/**
 * Bound a step by an absolute deadline, for work that must not hold up what follows it: a crash's
 * push decision, which has seconds before the process exits (`services/noticePush.ts`).
 */

/** The deadline passed before the work finished; the work itself goes on. */
export class DeadlineExceededError extends Error {
  constructor() {
    super('the deadline passed before the work finished')
    this.name = 'DeadlineExceededError'
  }
}

/**
 * The work's own result or error when it settles by `deadline` (milliseconds since the epoch), else a
 * DeadlineExceededError then; without a deadline, the work as it is. The work is not cancelled: it
 * goes on in the background, and its later result or error is dropped.
 */
export function beforeDeadline<T>(work: Promise<T>, deadline: number | null): Promise<T> {
  if (deadline === null) return work
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineExceededError()), Math.max(0, deadline - Date.now()))
    work.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      (err: unknown) => {
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error(String(err)))
      },
    )
  })
}

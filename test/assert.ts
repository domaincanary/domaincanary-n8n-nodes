/**
 * The few assertions the tests use, written here so the tests import nothing but relative files.
 *
 * n8n's linter (`n8n-node lint` in CI) lints every TypeScript file in the package, tests included,
 * and refuses an import it cannot resolve the way TypeScript does, or one from a package that is
 * not on n8n's list. A `jsr:` or import-map specifier fails both, so Deno's standard library is
 * not used here.
 */

export class AssertionError extends Error {
  override name = "AssertionError";
}

export function assert(condition: unknown, message = "assertion failed"): asserts condition {
  if (!condition) throw new AssertionError(message);
}

/** Deep equality for the plain data the tests compare: functions and other objects by identity. */
function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
}

export function assertEquals<T>(actual: T, expected: T, message?: string): void {
  if (equal(actual, expected)) return;
  const show = (value: unknown) => JSON.stringify(value) ?? String(value);
  throw new AssertionError(
    `${message ? `${message}: ` : ""}expected ${show(expected)}, got ${show(actual)}`,
  );
}

export function assertMatch(actual: string, pattern: RegExp, message?: string): void {
  assert(pattern.test(actual), message ?? `${JSON.stringify(actual)} does not match ${pattern}`);
}

/** The promise must reject with an error of this class whose message includes `includes`. */
export async function assertRejects(
  run: () => Promise<unknown>,
  ErrorClass: new (...args: never[]) => Error,
  includes: string,
): Promise<void> {
  let thrown: unknown = null;
  let rejected = false;
  await run().then(
    () => {},
    (error) => {
      rejected = true;
      thrown = error;
    },
  );
  assert(rejected, "expected the promise to reject");
  assert(thrown instanceof ErrorClass, `expected ${ErrorClass.name}, got ${String(thrown)}`);
  assert(thrown.message.includes(includes), `"${thrown.message}" lacks "${includes}"`);
}

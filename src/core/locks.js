import { AsyncLocalStorage } from "node:async_hooks";
import { resolveAccountId } from "../features/economy/bank.js";
const userLocks = new Map();
const lockContext = new AsyncLocalStorage();
const NESTED_LOCK_TIMEOUT_MS = 15000;
export function withUserLock(userId, task) {
  const lockKey = resolveAccountId(userId);
  const held = lockContext.getStore();
  if (held && held.has(lockKey)) return task();
  const previous = userLocks.get(lockKey) || Promise.resolve();
  let release;
  const gate = new Promise(function (resolve) {
    release = resolve;
  });
  const tail = previous.then(function () {
    return gate;
  });
  userLocks.set(lockKey, tail);
  tail.then(function () {
    if (userLocks.get(lockKey) === tail) userLocks.delete(lockKey);
  });
  const waiting = previous.then(function () {
    return true;
  });
  let acquired = waiting;
  let timer = null;
  if (held && held.size) {
    acquired = Promise.race([
      waiting,
      new Promise(function (resolve) {
        timer = setTimeout(function () {
          resolve(false);
        }, NESTED_LOCK_TIMEOUT_MS);
      }),
    ]);
  }
  return acquired.then(async function (ok) {
    if (timer) clearTimeout(timer);
    if (!ok) {
      waiting.then(release);
      throw new Error(
        "Das Konto wird gerade von einer anderen Aktion verwendet. Bitte versuche es erneut.",
      );
    }
    const store = new Set(held || []);
    store.add(lockKey);
    try {
      return await lockContext.run(store, task);
    } finally {
      store.delete(lockKey);
      release();
    }
  });
}
export const LOCKED_SLASH_COMMANDS = [
  "daily",
  "roulette",
  "coinflip",
  "jackpot",
  "crash",
  "highlow",
  "blackjack",
  "slot",
  "bank",
  "steal",
];

// Prints the ADMIN_PASSWORD_HASH line for a new admin password. The password isn't echoed or stored.
//   pnpm --filter @minuteflow/web admin-password
import { randomBytes, scryptSync } from "node:crypto";

const N = 32_768; // keep in step with src/lib/admin-credentials.ts

// Typed characters not yet used by a question (pasted or piped input can hold several lines at once).
let pending = "";
let waiting = null;
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  for (const ch of chunk) {
    if (ch === "\u0003") process.exit(130);
    if (ch === "\u007f") pending = pending.slice(0, -1);
    else pending += ch === "\r" ? "\n" : ch;
  }
  waiting?.();
});

function ask(question) {
  process.stdout.write(question);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    const check = () => {
      const end = pending.indexOf("\n");
      if (end < 0) return;
      const line = pending.slice(0, end);
      pending = pending.slice(end + 1);
      waiting = null;
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      resolve(line);
    };
    waiting = check;
    check();
  });
}

const password = await ask("New admin password: ");
if (password.length < 12) {
  console.error("Use at least 12 characters.");
  process.exit(1);
}
if ((await ask("Again: ")) !== password) {
  console.error("The passwords don't match.");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 });
console.log(`\nAdd this line to the env file:\nADMIN_PASSWORD_HASH=scrypt:${salt.toString("base64url")}:${hash.toString("base64url")}`);

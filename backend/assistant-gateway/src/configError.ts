/** Configuration that is missing or wrong. Every problem is collected, so one run shows all of them. */
export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('; '));
  }
}

const width = (text: string) => [...text.normalize('NFC')].length;

/** A boxed, red message on the terminal: short, and impossible to miss among other logs. */
export function formatConfigError(title: string, problems: readonly string[], hint: string, color = process.stderr.isTTY): string {
  const lines = [`✖  ${title}`, '', ...problems.map((problem) => `   • ${problem}`), '', `   ${hint}`];
  const inner = Math.max(...lines.map(width)) + 2;
  const row = (text: string) => `┃ ${text}${' '.repeat(inner - width(text) - 1)}┃`;
  const box = [`┏${'━'.repeat(inner)}┓`, ...lines.map(row), `┗${'━'.repeat(inner)}┛`].join('\n');
  return color ? `\x1b[1;31m${box}\x1b[0m` : box;
}

/** Prints the box and stops the process: nothing runs on a guessed configuration. */
export function exitWithConfigError(title: string, error: unknown, hint: string): never {
  const problems = error instanceof ConfigError ? error.problems : [error instanceof Error ? error.message : String(error)];
  process.stderr.write(`\n${formatConfigError(title, problems, hint)}\n\n`);
  process.exit(1);
}

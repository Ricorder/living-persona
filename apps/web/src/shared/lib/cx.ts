type ClassValue = string | number | false | null | undefined;

export function cx(...values: readonly ClassValue[]): string {
  const classes: string[] = [];
  for (const value of values) {
    if (!value) continue;
    classes.push(String(value));
  }
  return classes.join(' ');
}

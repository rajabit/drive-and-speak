/**
 * Interface text for one feature. Each feature keeps its own `strings.ts`:
 *   export const t = defineStrings({ start: 'Start' })
 */
export const defineStrings =
  <K extends string>(table: Record<K, string>) =>
  (key: K) =>
    table[key]

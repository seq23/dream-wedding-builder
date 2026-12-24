/** The Plan tab's reads, apart from the screen so a slow or failed read can be tested. They start
 * together; the plan-start day comes after, because it needs the wedding date. Any read that fails
 * fails the load: the screen says it could not read, and never shows an empty plan instead. */
export type PlanReads<Progress, Shared, Details> = {
  date(): Promise<string | null>;
  progress(): Promise<Progress>;
  shared(): Promise<Shared>;
  details(): Promise<Details>;
  kept(): Promise<string | null>;
  /** May write the start day, only while `live()`: a load that was given up on writes nothing. */
  began(date: string, live: () => boolean): Promise<string>;
};
type Timed = <T>(name: string, read: () => Promise<T>) => Promise<T>;

export async function loadPlan<Progress, Shared, Details>(reads: PlanReads<Progress, Shared, Details>, live: () => boolean, timed: Timed = (_, read) => read()) {
  const [date, progress, shared, details, kept] = await Promise.all([
    timed('date', reads.date), timed('progress', reads.progress), timed('shared', reads.shared),
    timed('details', reads.details), timed('kept', reads.kept),
  ]);
  const began = await timed('began', () => reads.began(date ?? '', live));
  return { date, progress, shared, details, kept, began };
}

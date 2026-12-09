export function optionalRows<T>({ data, error }: { data: T[] | null; error: { code: string } | null }): T[] {
  if (error && !["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code)) throw error;
  return error ? [] : data ?? [];
}

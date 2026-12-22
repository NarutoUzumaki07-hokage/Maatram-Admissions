export async function readData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error("Service unavailable");
  const data = await response.json();
  if (data.configured === false) throw new Error("Database is not configured");
  return data;
}

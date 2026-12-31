export type FetchError = Error & { status?: number; info?: unknown };

export const fetcher = async (url: string) => {
  const res = await fetch(url);
  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data
        ? String((data as { error: unknown }).error)
        : `Request failed with status ${res.status}`;
    const error: FetchError = new Error(message);
    error.status = res.status;
    error.info = data;
    throw error;
  }

  return data;
};

const dateTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDateTime = (d: Date) => `${dateTime.format(d)} IST`;
export const formatDay = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
export const formatCount = (n: number) => n.toLocaleString("en-IN");
export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;
export const SOURCE_LABEL = { web: "Web app", mcp: "MCP client", seed: "Demo setup" } as const;
/** First value of a search param, or undefined. */
export const param = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
export const intParam = (v: string | string[] | undefined) => { const n = Number(param(v)); return Number.isInteger(n) && n > 0 && n < 1e9 ? n : undefined; };

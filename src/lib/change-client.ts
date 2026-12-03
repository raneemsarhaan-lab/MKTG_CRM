/**
 * Spec 034 (R7): the latest boards' change number the browser has heard (from the notification pulse,
 * every 5 s). A page shown from the browser's memory compares it with the number its data was built at.
 */
let latest: string | null | undefined

export function setLatestVersion(v: string | null | undefined) { if (v !== undefined) latest = v }
export function latestVersion(): string | null | undefined { return latest }

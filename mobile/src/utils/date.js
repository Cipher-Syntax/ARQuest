/**
 * Local-calendar date helpers.
 *
 * The API stores birthdates as date-only strings (`YYYY-MM-DD`). Parsing those
 * with `new Date("YYYY-MM-DD")` treats them as UTC midnight, and formatting a
 * picked date with `toISOString()` shifts it to UTC, which moves the calendar
 * day backwards in UTC+ timezones (e.g. the Philippines). These helpers always
 * work in the device's local calendar.
 */

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parse a `YYYY-MM-DD` string (or a Date) into a local Date at midnight.
 * Returns null when the value is missing or invalid.
 */
export function parseDateOnly(value) {
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }

    if (typeof value !== "string") return null;

    const match = DATE_ONLY_PATTERN.exec(value.slice(0, 10));
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const parsed = new Date(year, month, day);

    if (
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month ||
        parsed.getDate() !== day
    ) {
        return null;
    }

    return parsed;
}

/**
 * Format a local Date as a `YYYY-MM-DD` string for the API.
 */
export function toDateOnlyString(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

/**
 * Human-readable date for display (e.g. "Jan 5, 2005").
 */
export function formatDateDisplay(value, locale) {
    const date = parseDateOnly(value);
    if (!date) return "";

    return date.toLocaleDateString(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

/**
 * Latest birthdate that satisfies the 18+ registration rule.
 */
export function getAdultCutoffDate(today = new Date()) {
    return new Date(
        today.getFullYear() - 18,
        today.getMonth(),
        today.getDate()
    );
}

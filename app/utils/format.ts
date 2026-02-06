/**
 * Formats a number or numeric string to Vietnamese locale style:
 * - Thousands separator: .
 * - Decimal separator: ,
 */
export function formatNumber(value: string | number | undefined | null): string {
    if (value === undefined || value === null || value === "") return "---";

    // Convert to number if string
    const num = typeof value === "string" ? parseFloat(value.replace(/,/g, "")) : value;

    if (isNaN(num)) return String(value);

    return new Intl.NumberFormat("vi-VN").format(num);
}

/**
 * Formats large amounts of money to human-readable units: tỷ, triệu, ngàn
 * Example: 1.500.000.000 -> 1,5 tỷ
 *          500.000.000   -> 500 triệu
 */
export function formatCurrencyLarge(value: string | number | undefined | null): string {
    if (value === undefined || value === null || value === "") return "---";
    if (value === 0 || value === "0") return "0";

    let num: number;
    if (typeof value === "string") {
        let cleanValue = value.toLowerCase().replace(/[\.\,\sđ]/g, "");

        if (cleanValue.includes("tỷ")) {
            num = parseFloat(cleanValue.replace("tỷ", "")) * 1000000000;
        } else if (cleanValue.includes("triệu")) {
            num = parseFloat(cleanValue.replace("triệu", "")) * 1000000;
        } else if (cleanValue.includes("ngàn")) {
            num = parseFloat(cleanValue.replace("ngàn", "")) * 1000;
        } else {
            num = parseFloat(cleanValue);
        }
    } else {
        num = value;
    }

    if (isNaN(num)) return "0";

    if (num >= 1000000000) {
        const result = num / 1000000000;
        return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(result) + " tỷ";
    }
    if (num >= 1000000) {
        const result = num / 1000000;
        return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(result) + " triệu";
    }
    if (num >= 1000) {
        const result = num / 1000;
        return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(result) + " ngàn";
    }

    return new Intl.NumberFormat("vi-VN").format(num);
}


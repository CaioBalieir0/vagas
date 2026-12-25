export function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function buildKeywordPattern(keywords: readonly string[]): RegExp {
  const alternatives = keywords
    .map((keyword) => normalizeText(keyword).trim())
    .filter(Boolean)
    .map((keyword) => keyword
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/ +/g, "\\s+")
      .replaceAll("/", "\\s*/\\s*"));

  return new RegExp(alternatives.length > 0
    ? `(?<!\\w)(?:${alternatives.join("|")})(?!\\w)`
    : "(?!)");
}

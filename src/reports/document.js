import { readPanel } from "./panel.js";
import { reviewReady } from "./markers.js";

// Never count a page just because a header, page number or watermark was readable.
export function pageReview(data) {
  const { fields, unknown } = data.fields ? data : readPanel(data.lines);
  const pages = data.pages.map(({ page, source, failed }) => {
    const found = fields.some((f) => f.rows.some((row) => row.page === page));
    return {
      page,
      source,
      status: !failed && found ? "extracted" : "unresolved",
    };
  });
  return { fields, unknown, pages, source: data.source };
}
export function coverageReady(pages) {
  return (
    Array.isArray(pages) &&
    pages.length > 0 &&
    pages.every((p, i) => p.page === i + 1 && p.status === "extracted")
  );
}
export function reviewComplete(review, numbers, checks) {
  if (!review) return true;
  return (
    coverageReady(review.pages) &&
    reviewReady(review.fields, numbers) &&
    review.unknown.every((_, i) => checks["unknown-" + i] === true) &&
    review.fields.every(
      (f, i) =>
        !f.rows.length ||
        f.value === numbers[i] ||
        checks["edit-" + i] === numbers[i],
    )
  );
}

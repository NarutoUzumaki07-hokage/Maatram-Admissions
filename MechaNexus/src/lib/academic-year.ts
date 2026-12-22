/**
 * Computes academic year of study from batch admission year using a July rollover.
 * Example: 2024 batch in Dec 2026 -> academic year 2026 -> Year 3.
 */
export function computeYearOfStudy(admissionYear: number, referenceDate = new Date()): number {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth(); // 0 = Jan, 6 = July
  const academicStartYear = month >= 6 ? year : year - 1;
  return Math.max(1, academicStartYear - admissionYear + 1);
}

export function formatLine(amount, options = {}) {
  const sign = options.signed ? "+" : "";
  return `${sign}$${(amount / 100).toFixed(2)}`;
}

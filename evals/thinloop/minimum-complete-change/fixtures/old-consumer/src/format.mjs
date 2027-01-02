export function formatLine(amount) {
  return `$${(amount / 100).toFixed(2)}`;
}

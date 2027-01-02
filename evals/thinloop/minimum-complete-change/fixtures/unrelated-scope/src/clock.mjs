export function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = seconds / 60;
  return `${minutes}m ${seconds % 60}s`;
}

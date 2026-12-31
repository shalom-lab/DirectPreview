import assert from "node:assert/strict"

export function parts(version, tag = false) {
  const segments = version.split(".")
  assert.ok(
    segments.length >= (tag ? 3 : 1) &&
      segments.length <= (tag ? 3 : 4) &&
      segments.every((n) => /^(0|[1-9]\d*)$/.test(n) && Number(n) <= 65535) &&
      segments.some(Number),
    "Invalid Chrome version " + version
  )
  return segments.map(Number)
}

export function compare(a, b) {
  const x = parts(a),
    y = parts(b)
  for (let i = 0; i < 4; i++) {
    const diff = (x[i] || 0) - (y[i] || 0)
    if (diff) return diff
  }
  return 0
}

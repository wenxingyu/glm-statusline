// 兼容 1.0.14 的独立 cost 分段。已有 tok 时保留其位置，否则沿用 cost 的位置。
export function migrateCostSegments(segments) {
  if (!Array.isArray(segments) || !segments.includes('cost')) return segments;
  const migrated = segments.filter((segment) => segment !== 'cost');
  if (!migrated.includes('tok')) migrated.splice(segments.indexOf('cost'), 0, 'tok');
  return migrated;
}

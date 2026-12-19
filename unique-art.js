// Public asset identifiers only; callers must authorize entity visibility separately.
export function assignUniqueArt(w, entityType, entityId, asset) {
  if (!['character','location'].includes(entityType) || typeof entityId !== 'string' || !entityId || entityId.length > 200) throw Error('invalid artwork identity');
  if (!asset || typeof asset.id !== 'string' || !asset.id || !/^[a-f0-9]{64}$/.test(asset.sha256 ?? '') || asset.approved !== true) throw Error('approved artwork required');
  const registry = w.uniqueArt ??= {entities:{}, hashes:{}, assets:{}};
  const key = entityType + ':' + entityId;
  const hash = asset.sha256;
  const assetKey = 'asset:' + asset.id;
  if (Object.hasOwn(registry.hashes,hash) && registry.hashes[hash] !== key) throw Error('artwork already assigned');
  if (Object.hasOwn(registry.assets,assetKey) && registry.assets[assetKey] !== key) throw Error('asset already assigned');
  const entry = registry.entities[key] ??= {history:[]};
  if (entry.current?.sha256 === hash && entry.current?.id === asset.id) return entry.current;
  const current = {id:asset.id,sha256:hash,assignedDay:w.day};
  if (entry.current) entry.history.push(entry.current);
  entry.current = current;
  registry.hashes[hash] = key;
  registry.assets[assetKey] = key;
  return current;
}
export function uniqueArtFor(w,entityType,entityId) {
  return w.uniqueArt?.entities?.[entityType+':'+entityId]?.current ?? null;
}

export function normalizeLocationKey(rawTenantOrCity) {
  if (!rawTenantOrCity) return '';
  let s = String(rawTenantOrCity).trim().toLowerCase().replace(/\s+/g, '-');
  while (s.startsWith('zudo-zudo-')) {
    s = s.replace('zudo-zudo-', 'zudo-');
  }
  if (!s || ['global', 'null', 'undefined', 'all'].includes(s)) return '';
  if (s === 'bangalore' || s === 'bengaluru' || s === 'zudo-bangalore') {
    return 'zudo-bengaluru';
  }
  if (!s.startsWith('zudo-') && !/^[0-9a-f]{24}$/i.test(s)) {
    s = `zudo-${s}`;
  }
  return s;
}

export function getActiveLocationKey(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return 'default';
  const tenant = storage.getItem('zudo_tenant_id') || '';
  const city = storage.getItem('selectedCity') || '';
  return normalizeLocationKey(tenant || city) || 'default';
}

export function getLocationScopedStorageKeys(locKey = getActiveLocationKey()) {
  const safeKey = locKey || 'default';
  return {
    cartKey: `zudo_cart_items_${safeKey}`,
    wishlistKey: `zudo_wishlist_items_${safeKey}`
  };
}

export function readLocationScopedItems(kind, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return [];
  const locKey = getActiveLocationKey(storage);
  if (locKey === 'default') return [];
  const { cartKey, wishlistKey } = getLocationScopedStorageKeys(locKey);
  const targetKey = kind === 'wishlist' ? wishlistKey : cartKey;
  const raw = storage.getItem(targetKey);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(item => !item?.locationKey || item.locationKey === locKey);
  } catch (e) {
    return [];
  }
}

export function writeLocationScopedItems(kind, items, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return;
  const locKey = getActiveLocationKey(storage);
  if (locKey === 'default') return;
  const { cartKey, wishlistKey } = getLocationScopedStorageKeys(locKey);
  const targetKey = kind === 'wishlist' ? wishlistKey : cartKey;
  const sanitized = Array.isArray(items)
    ? items.filter(item => !item?.locationKey || item.locationKey === locKey)
    : [];
  storage.setItem(targetKey, JSON.stringify(sanitized));
}

export function clearLegacyCartAndWishlist(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return;
  storage.removeItem('zudo_cart_items');
  storage.removeItem('zudo_wishlist_items');
}

export function reconcileItemsWithLocationCatalog(items, activeProducts, activeLocKey) {
  if (!Array.isArray(items) || !Array.isArray(activeProducts)) return [];
  const validProductIds = new Set(activeProducts.map(p => String(p._id || p.id)));
  return items.filter((item) => {
    const itemId = String(item._id || item.id || '');
    if (!itemId || !validProductIds.has(itemId)) return false;
    if (item.locationKey && activeLocKey && item.locationKey !== activeLocKey) return false;
    return true;
  });
}

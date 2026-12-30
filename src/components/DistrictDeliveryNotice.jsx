import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CalendarDays, MapPin, Truck, Info, RefreshCw, Clock } from 'lucide-react';
import { API_URL } from '../config';
import { isBangaloreLocationValue, calculateBangaloreDeliverySchedule } from '../utils/deliverySchedule';

const getTodayWeekday = () => {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[new Date().getDay()] || 'Monday';
};

export default function DistrictDeliveryNotice({ compact = false }) {
  const [selectedCity, setSelectedCity] = useState(() => localStorage.getItem('selectedCity') || '');
  const [tenantId, setTenantId] = useState(() => localStorage.getItem('zudo_tenant_id') || '');
  const [loading, setLoading] = useState(false);
  const [locationMeta, setLocationMeta] = useState(null);
  const [items, setItems] = useState([]);
  const [activeDay, setActiveDay] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [bangaloreSchedule, setBangaloreSchedule] = useState(null);

  const syncLocationFromStorage = useCallback(() => {
    const nextCity = localStorage.getItem('selectedCity') || '';
    const nextTenant = localStorage.getItem('zudo_tenant_id') || '';
    setSelectedCity((prev) => (prev !== nextCity ? nextCity : prev));
    setTenantId((prev) => (prev !== nextTenant ? nextTenant : prev));
  }, []);

  useEffect(() => {
    const handleStorageOrLocationChange = () => {
      syncLocationFromStorage();
    };
    window.addEventListener('storage', handleStorageOrLocationChange);
    window.addEventListener('zudo-location-changed', handleStorageOrLocationChange);
    return () => {
      window.removeEventListener('storage', handleStorageOrLocationChange);
      window.removeEventListener('zudo-location-changed', handleStorageOrLocationChange);
    };
  }, [syncLocationFromStorage]);

  const fetchDeliveryInfo = useCallback(async () => {
    const locationHeader = tenantId || selectedCity || '';
    if (!locationHeader) {
      setItems([]);
      setLocationMeta(null);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const [res, scheduleRes] = await Promise.all([
        fetch(`${API_URL}/district-delivery-info/public`, {
          headers: {
            'x-location': locationHeader,
            'x-tenant-id': locationHeader,
          },
          cache: 'no-store',
        }),
        isBangaloreLocationValue(locationHeader)
          ? fetch(`${API_URL}/deliveryslots/schedule`, {
              headers: {
                'x-location': locationHeader,
                'x-tenant-id': locationHeader,
              },
              cache: 'no-store',
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (scheduleRes && scheduleRes.ok) {
        const sData = await scheduleRes.json().catch(() => null);
        if (sData?.isBangalore) {
          setBangaloreSchedule(sData);
        } else {
          setBangaloreSchedule(null);
        }
      } else if (isBangaloreLocationValue(locationHeader)) {
        setBangaloreSchedule(calculateBangaloreDeliverySchedule(new Date()));
      } else {
        setBangaloreSchedule(null);
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setItems([]);
        setLocationMeta(null);
        if (res.status !== 400) {
          setErrorMsg(data.message || 'Unable to load district delivery schedule.');
        }
        return;
      }

      const fetchedItems = Array.isArray(data.items) ? data.items : [];
      setLocationMeta(data.location || null);
      setItems(fetchedItems);

      // Select smart default item for this location: today match if configured, else first item
      const today = getTodayWeekday().toLowerCase();
      const todayMatch = fetchedItems.find((i) =>
        String(i.deliveryDay || '').toLowerCase().includes(today)
      );
      if (todayMatch) {
        setActiveDay(todayMatch.deliveryDay);
      } else if (fetchedItems.length > 0) {
        setActiveDay(fetchedItems[0].deliveryDay);
      } else {
        setActiveDay('');
      }
    } catch (err) {
      console.error('Error loading district delivery info:', err);
      setErrorMsg('Unable to load delivery information right now.');
    } finally {
      setLoading(false);
    }
  }, [selectedCity, tenantId]);

  useEffect(() => {
    fetchDeliveryInfo();
  }, [fetchDeliveryInfo]);

  const activeItem = useMemo(() => {
    if (!items.length) return null;
    return items.find((item) => item.deliveryDay === activeDay) || items[0] || null;
  }, [items, activeDay]);

  const districtDisplayName = locationMeta?.city || locationMeta?.name || selectedCity || 'your location';

  if (!selectedCity && !tenantId) {
    return null;
  }

  if (compact) {
    return (
      <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40 rounded-2xl p-5 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Truck size={16} />
            </div>
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-emerald-950 dark:text-emerald-200">
                Delivery Schedule Notice — {districtDisplayName}
              </h4>
              {locationMeta?.state && (
                <p className="text-[10px] font-bold text-emerald-700/80 dark:text-emerald-400/80">
                  {locationMeta.state}
                </p>
              )}
            </div>
          </div>

          {items.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {items.map((item) => (
                <button
                  key={item._id || item.deliveryDay}
                  type="button"
                  onClick={() => setActiveDay(item.deliveryDay)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                    activeItem?.deliveryDay === item.deliveryDay
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white dark:bg-white/10 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-white/10 hover:bg-emerald-100'
                  }`}
                >
                  {item.deliveryDay}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Loading delivery info...</p>
        ) : activeItem ? (
          <div className="bg-white/80 dark:bg-black/20 rounded-xl p-3.5 border border-emerald-100 dark:border-white/10">
            <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
              {activeItem.deliveryDay}
            </p>
            <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
              {activeItem.deliveryInfo}
            </p>
          </div>
        ) : (
          <p className="text-xs font-semibold text-emerald-800/80 dark:text-emerald-300/80">
            Standard delivery schedule applies for {districtDisplayName}. Select a preferred delivery slot below.
          </p>
        )}
      </div>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-2">
      <div className="bg-white dark:bg-[#141414] rounded-3xl border border-emerald-100 dark:border-white/10 shadow-[0_12px_36px_-12px_rgba(6,78,59,0.12)] overflow-hidden">
        <div className="p-5 md:p-6 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-white dark:from-emerald-950/40 dark:via-teal-950/20 dark:to-[#141414] border-b border-emerald-100/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20 flex-shrink-0">
              <CalendarDays size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base md:text-lg font-black text-gray-900 dark:text-white tracking-tight">
                  District Delivery Information
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-black uppercase tracking-wider">
                  <MapPin size={11} />
                  {districtDisplayName}
                  {locationMeta?.state ? `, ${locationMeta.state}` : ''}
                </span>
              </div>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 mt-0.5">
                Dispatch and delivery guidelines for {districtDisplayName}.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchDeliveryInfo}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-white/10 transition-all disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        <div className="p-5 md:p-6 space-y-4">
          {bangaloreSchedule?.isBangalore && (
            <div className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              bangaloreSchedule.isBeforeCutoff
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/50 text-emerald-900 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200'
            }`}>
              <div className="flex items-center gap-2.5">
                <Clock size={16} className={bangaloreSchedule.isBeforeCutoff ? 'text-emerald-600' : 'text-amber-600'} />
                <div>
                  <p className="text-xs font-black tracking-tight">{bangaloreSchedule.message}</p>
                  <p className="text-[11px] font-bold opacity-80">
                    10:00 AM IST Cut-Off ({bangaloreSchedule.deliveryDayLabel})
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-xl bg-white dark:bg-black/25 border border-black/5 text-xs font-black tracking-wide">
                Expected Delivery: {bangaloreSchedule.expectedDeliveryDisplay}
              </span>
            </div>
          )}

          {/* Dynamic schedule tabs only when multiple delivery notices exist for this district */}
          {items.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {items.map((item) => {
                const isSelected = activeItem?.deliveryDay === item.deliveryDay;
                return (
                  <button
                    key={item._id || item.deliveryDay}
                    type="button"
                    onClick={() => setActiveDay(item.deliveryDay)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black tracking-wide transition-all ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100'
                    }`}
                  >
                    <span>{item.deliveryDay}</span>
                  </button>
                );
              })}
            </div>
          )}

          {errorMsg ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-2">
              <Info size={16} className="flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : loading ? (
            <div className="p-5 rounded-2xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/10 text-xs font-bold text-gray-500 dark:text-gray-400">
              Loading delivery updates for {districtDisplayName}...
            </div>
          ) : activeItem ? (
            <div className="p-4 md:p-5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Truck size={18} />
              </div>
              <div className="space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    {activeItem.deliveryDay} — {districtDisplayName}
                  </span>
                </div>
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 leading-relaxed whitespace-pre-wrap">
                  {activeItem.deliveryInfo}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border border-dashed border-gray-200 dark:border-white/10 flex items-center gap-3 text-gray-500 dark:text-gray-400">
              <Info size={18} className="text-emerald-600 flex-shrink-0" />
              <p className="text-xs md:text-sm font-semibold">
                No special delivery notices configured for {districtDisplayName} right now. Standard delivery options apply at checkout.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

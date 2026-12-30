const IST_OFFSET_MS = 330 * 60 * 1000;
const BANGALORE_CUTOFF_HOUR_IST = 10;

const pad2 = (n) => String(n).padStart(2, '0');
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isBangaloreLocationValue(value) {
  if (!value) return false;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    return s.includes('bangalore') || s.includes('bengaluru');
  }
  if (typeof value === 'object') {
    return [value.city, value.name, value.dbName, value.locationName, value.shippingAddress?.city].some((v) => {
      if (!v) return false;
      const s = String(v).trim().toLowerCase();
      return s.includes('bangalore') || s.includes('bengaluru');
    });
  }
  return false;
}

export function isBangaloreActiveLocation() {
  try {
    const city = localStorage.getItem('selectedCity') || '';
    const tenantId = localStorage.getItem('zudo_tenant_id') || '';
    return isBangaloreLocationValue(city) || isBangaloreLocationValue(tenantId);
  } catch {
    return false;
  }
}

export function formatDateKeyIST(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS_SHORT[utc.getUTCDay()]}, ${pad2(utc.getUTCDate())} ${MONTHS_SHORT[utc.getUTCMonth()]} ${utc.getUTCFullYear()}`;
}

export function calculateBangaloreDeliverySchedule(dateInput = new Date(), serverClockOffsetMs = 0) {
  const base = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const effectiveMs = (isNaN(base.getTime()) ? Date.now() : base.getTime()) + (Number(serverClockOffsetMs) || 0);
  const istShifted = new Date(effectiveMs + IST_OFFSET_MS);

  const istYear = istShifted.getUTCFullYear();
  const istMonth = istShifted.getUTCMonth();
  const istDay = istShifted.getUTCDate();
  const istHour = istShifted.getUTCHours();
  const istMinute = istShifted.getUTCMinutes();

  const isBeforeCutoff = istHour < BANGALORE_CUTOFF_HOUR_IST;
  const offsetDays = isBeforeCutoff ? 0 : 1;

  const targetUTC = new Date(Date.UTC(istYear, istMonth, istDay + offsetDays));
  const expectedDeliveryDateKey = `${targetUTC.getUTCFullYear()}-${pad2(targetUTC.getUTCMonth() + 1)}-${pad2(targetUTC.getUTCDate())}`;
  const expectedDeliveryDisplay = `${WEEKDAYS_SHORT[targetUTC.getUTCDay()]}, ${pad2(targetUTC.getUTCDate())} ${MONTHS_SHORT[targetUTC.getUTCMonth()]} ${targetUTC.getUTCFullYear()}`;

  return {
    isBangalore: true,
    cutoffRuleActive: true,
    cutoffTime: '10:00 AM IST',
    istHour,
    istMinute,
    isBeforeCutoff,
    isSameDayDelivery: isBeforeCutoff,
    deliveryType: isBeforeCutoff ? 'same_day' : 'next_day',
    deliveryDayLabel: isBeforeCutoff ? 'Same Day (Today)' : 'Next Delivery Day',
    expectedDeliveryDateKey,
    expectedDeliveryDisplay,
    message: isBeforeCutoff
      ? 'Order before 10:00 AM – Get delivery today.'
      : 'Order after 10:00 AM – Get delivery on the next delivery day.',
  };
}

export function getOrderExpectedDeliveryDisplay(order) {
  if (!order) return null;
  if (order.expectedDeliveryDisplay) {
    return {
      dateLabel: order.expectedDeliveryDisplay,
      dayLabel: order.expectedDeliveryDayLabel || (order.isSameDayDelivery ? 'Same Day (Today)' : 'Next Delivery Day'),
      isSameDay: Boolean(order.isSameDayDelivery),
      message: order.deliveryScheduleMessage || '',
    };
  }
  if (order.expectedDeliveryDateKey) {
    return {
      dateLabel: formatDateKeyIST(order.expectedDeliveryDateKey),
      dayLabel: order.expectedDeliveryDayLabel || (order.isSameDayDelivery ? 'Same Day (Today)' : 'Next Delivery Day'),
      isSameDay: Boolean(order.isSameDayDelivery),
      message: order.deliveryScheduleMessage || '',
    };
  }
  if (order.expectedDeliveryDate) {
    const ist = new Date(new Date(order.expectedDeliveryDate).getTime() + IST_OFFSET_MS);
    const key = `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
    return {
      dateLabel: formatDateKeyIST(key),
      dayLabel: order.expectedDeliveryDayLabel || (order.isSameDayDelivery ? 'Same Day (Today)' : 'Next Delivery Day'),
      isSameDay: Boolean(order.isSameDayDelivery),
      message: order.deliveryScheduleMessage || '',
    };
  }
  return null;
}

import React from 'react';
import { Trash2, ArrowLeft, ShoppingBag, CreditCard, ChevronRight, Clock, Tag, Ticket, X, CheckCircle2, AlertCircle, Sparkles, Loader2, Calendar } from 'lucide-react';
import { cleanImageUrl, API_URL } from '../config';
import { calculateItemPricing, calculateCartSummary, round2 } from '../utils/pricing';
import { isBangaloreActiveLocation, calculateBangaloreDeliverySchedule } from '../utils/deliverySchedule';

export default function CartPage({ cartItems, onUpdateQuantity, onRemove, onNavigate, isB2B, appliedCoupon, setAppliedCoupon }) {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const isB2BPending = user?.role === 'b2b' && !user.isVerified;

  const [settings, setSettings] = React.useState({
    minimumBillAmountB2B: 2000,
    minimumBillAmountB2C: 1000
  });

  // Coupon modal & state
  const [couponModalOpen, setCouponModalOpen] = React.useState(false);
  const [availableCoupons, setAvailableCoupons] = React.useState([]);
  const [ineligibleCoupons, setIneligibleCoupons] = React.useState([]);
  const [couponsLoading, setCouponsLoading] = React.useState(false);
  const [couponCodeInput, setCouponCodeInput] = React.useState('');
  const [applyingCode, setApplyingCode] = React.useState(null);
  const [couponError, setCouponError] = React.useState('');
  const [couponMessage, setCouponMessage] = React.useState('');
  const [bangaloreSchedule, setBangaloreSchedule] = React.useState(null);

  const buildLocationHeaders = React.useCallback(() => {
    const selectedCity = localStorage.getItem('selectedCity');
    const savedTenantId = localStorage.getItem('zudo_tenant_id');
    const locationHeader = savedTenantId || selectedCity || '';
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      'x-tenant-id': locationHeader,
      'x-location': locationHeader,
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
  }, []);

  const buildCartApiItems = React.useCallback(() => {
    return cartItems.map(item => ({
      productId: item._id || item.id,
      product: item._id || item.id,
      variantId: item.variantId || null,
      variantSize: item.variantSize || item.selectedPacketSize || item.sizeName || null,
      selectedPacketSize: item.selectedPacketSize || item.variantSize || null,
      quantity: item.quantity,
      name: item.name
    }));
  }, [cartItems]);

  React.useEffect(() => {
    const fetchSettings = async () => {
      try {
        const selectedCity = localStorage.getItem('selectedCity');
        const savedTenantId = localStorage.getItem('zudo_tenant_id');
        const locationHeader = savedTenantId || selectedCity || '';

        const res = await fetch(`${API_URL}/commissions/public/minimum-billing`, {
          headers: {
            'x-tenant-id': locationHeader,
            'x-location': locationHeader
          }
        });
        if (res.ok) {
          const data = await res.json();
          setSettings(data);
        }
      } catch (err) {
        console.error('Failed to fetch billing settings:', err);
      }
    };
    fetchSettings();

    const fetchBangaloreSchedule = async () => {
      if (!isBangaloreActiveLocation()) {
        setBangaloreSchedule(null);
        return;
      }
      try {
        const selectedCity = localStorage.getItem('selectedCity');
        const savedTenantId = localStorage.getItem('zudo_tenant_id');
        const locationHeader = savedTenantId || selectedCity || '';
        const res = await fetch(`${API_URL}/deliveryslots/schedule`, {
          headers: {
            'x-tenant-id': locationHeader,
            'x-location': locationHeader
          },
          cache: 'no-store'
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.isBangalore) {
            setBangaloreSchedule(data);
            return;
          }
        }
        setBangaloreSchedule(calculateBangaloreDeliverySchedule(new Date()));
      } catch {
        setBangaloreSchedule(calculateBangaloreDeliverySchedule(new Date()));
      }
    };
    fetchBangaloreSchedule();
  }, []);

  // Revalidate currently applied coupon whenever cart items change
  React.useEffect(() => {
    if (!appliedCoupon?.code || cartItems.length === 0) return;

    let cancelled = false;
    const revalidate = async () => {
      try {
        const res = await fetch(`${API_URL}/coupons/validate`, {
          method: 'POST',
          headers: buildLocationHeaders(),
          body: JSON.stringify({
            code: appliedCoupon.code,
            items: buildCartApiItems(),
            role: isB2B ? 'b2b' : 'b2c'
          })
        });
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.valid) {
          setAppliedCoupon({
            code: data.appliedCode || appliedCoupon.code,
            coupon: data.coupon,
            discountAmount: Number(data.discountAmount || 0),
            originalProductSubtotal: Number(data.originalProductSubtotal || 0),
            finalProductSubtotal: Number(data.finalProductSubtotal || 0)
          });
          setCouponError('');
        } else {
          setAppliedCoupon(null);
          setCouponMessage('');
          setCouponError(data.message || 'Applied coupon is no longer valid for your cart.');
        }
      } catch (err) {
        console.error('Coupon revalidation failed:', err);
      }
    };
    revalidate();
    return () => { cancelled = true; };
  }, [cartItems, isB2B]);

  const fetchAvailableCoupons = async () => {
    setCouponsLoading(true);
    setCouponError('');
    try {
      const res = await fetch(`${API_URL}/coupons/available`, {
        method: 'POST',
        headers: buildLocationHeaders(),
        body: JSON.stringify({
          items: buildCartApiItems(),
          role: isB2B ? 'b2b' : 'b2c'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to load available coupons');
      }
      setAvailableCoupons(Array.isArray(data.availableCoupons) ? data.availableCoupons : []);
      setIneligibleCoupons(Array.isArray(data.ineligibleCoupons) ? data.ineligibleCoupons : []);
    } catch (err) {
      setCouponError(err.message || 'Could not fetch coupons');
      setAvailableCoupons([]);
      setIneligibleCoupons([]);
    } finally {
      setCouponsLoading(false);
    }
  };

  const handleOpenCoupons = () => {
    setCouponError('');
    setCouponModalOpen(true);
    fetchAvailableCoupons();
  };

  const handleApplyCouponCode = async (rawCode) => {
    const cleanCode = String(rawCode || '').trim().toUpperCase();
    if (!cleanCode) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    setApplyingCode(cleanCode);
    setCouponError('');
    setCouponMessage('');
    try {
      const res = await fetch(`${API_URL}/coupons/validate`, {
        method: 'POST',
        headers: buildLocationHeaders(),
        body: JSON.stringify({
          code: cleanCode,
          items: buildCartApiItems(),
          role: isB2B ? 'b2b' : 'b2c'
        })
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setCouponError(data.message || 'Coupon is not valid for your cart.');
        return;
      }
      setAppliedCoupon({
        code: data.appliedCode || cleanCode,
        coupon: data.coupon,
        discountAmount: Number(data.discountAmount || 0),
        originalProductSubtotal: Number(data.originalProductSubtotal || 0),
        finalProductSubtotal: Number(data.finalProductSubtotal || 0)
      });
      setCouponCodeInput('');
      setCouponMessage(data.message || `Coupon "${cleanCode}" applied!`);
      setCouponModalOpen(false);
    } catch (err) {
      setCouponError(err.message || 'Failed to apply coupon');
    } finally {
      setApplyingCode(null);
    }
  };

  const handleRemoveCoupon = async () => {
    const prevCode = appliedCoupon?.code;
    setAppliedCoupon(null);
    setCouponError('');
    setCouponMessage('');
    try {
      await fetch(`${API_URL}/coupons/remove`, {
        method: 'POST',
        headers: buildLocationHeaders(),
        body: JSON.stringify({
          code: prevCode,
          items: buildCartApiItems()
        })
      });
    } catch {
      // Non-blocking cleanup
    }
  };

  const minBillingAmount = isB2B ? settings.minimumBillAmountB2B : settings.minimumBillAmountB2C;

  const formatPrice = (val) => {
    if (val === undefined || val === null) return '0';
    const priceStr = String(val).replace(/[^\d.]/g, '');
    const num = parseFloat(priceStr) || 0;
    return Number.isInteger(num) ? String(num) : num.toFixed(2);
  };

  const cartSummary = calculateCartSummary(cartItems, isB2B);
  const subtotal = appliedCoupon?.originalProductSubtotal > 0 ? appliedCoupon.originalProductSubtotal : cartSummary.subtotal;
  const deliveryFee = cartSummary.deliveryFee;
  const couponDiscount = appliedCoupon ? round2(Math.min(Number(appliedCoupon.discountAmount || 0), subtotal)) : 0;
  const finalProductSubtotal = round2(Math.max(0, subtotal - couponDiscount));
  const total = round2(finalProductSubtotal + deliveryFee);

  if (isB2BPending) {
    return (
      <div className="container mx-auto px-6 py-20 flex flex-col items-center justify-center min-h-[70vh]">
        <div className="w-48 h-48 bg-amber-50 rounded-full flex items-center justify-center mb-8 relative">
          <div className="absolute inset-0 bg-amber-100 rounded-full animate-ping opacity-20"></div>
          <Clock size={80} className="text-amber-500 relative z-10" />
        </div>
        <h2 className="text-4xl font-black text-gray-900 mb-4 tracking-tight">Verification Pending</h2>
        <p className="text-gray-500 mb-10 font-bold max-w-sm text-center leading-relaxed">
          Your business account is currently under review. Once verified, you'll be able to access wholesale prices and complete your purchase.
        </p>
        <button 
          onClick={() => onNavigate('home')}
          className="bg-gray-900 hover:bg-black text-white font-black py-4 px-12 rounded-2xl shadow-2xl shadow-gray-900/30 transition-all transform hover:-translate-y-1 hover:scale-105 active:scale-95 flex items-center gap-2"
        >
          <ArrowLeft size={20} /> Return to Store
        </button>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="container mx-auto px-6 py-20 flex flex-col items-center justify-center min-h-[70vh]">
        <div className="w-48 h-48 bg-emerald-50 rounded-full flex items-center justify-center mb-8 relative">
          <div className="absolute inset-0 bg-emerald-100 rounded-full animate-ping opacity-20"></div>
          <ShoppingBag size={80} className="text-emerald-200 relative z-10" />
        </div>
        <h2 className="text-4xl font-black text-gray-900 mb-4 tracking-tight">Your cart is empty</h2>
        <p className="text-gray-500 mb-10 font-bold max-w-sm text-center leading-relaxed">Ready to fill your kitchen with the freshest ingredients? Let's start shopping!</p>
        <button 
          onClick={() => onNavigate('home')}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-black py-4 px-12 rounded-2xl shadow-2xl shadow-emerald-600/30 transition-all transform hover:-translate-y-1 hover:scale-105 active:scale-95"
        >
          Explore Store
        </button>
      </div>
    );
  }

  return (
    <div className="bg-[#fcfdfd] min-h-screen pb-24">
      {/* Page Header Area */}
      <div className="bg-emerald-600 pt-10 pb-20 px-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
        <div className="max-w-6xl mx-auto relative z-10">
          <button 
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-emerald-100 hover:text-white font-black text-xs uppercase tracking-widest mb-4 transition-all group"
          >
            <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" /> 
            Back to Store
          </button>
          <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">Shopping Cart</h1>
          <p className="text-emerald-100/60 font-bold mt-1 text-sm">You have {cartItems.length} items in your basket</p>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 -mt-8 relative z-20">
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Cart Items List */}
          <div className="w-full lg:w-2/3 space-y-6">
            <div className="bg-white rounded-[2rem] shadow-xl shadow-emerald-900/5 border border-gray-100 overflow-hidden">
              <div className="p-8 border-b border-gray-50 flex items-center justify-between">
                <h3 className="text-xl font-black text-gray-900">Items Summary</h3>
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest bg-gray-50 px-3 py-1 rounded-full">{cartItems.length} Products</span>
              </div>
              
              <div className="divide-y divide-gray-50">
                {cartItems.map(item => (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center gap-6 p-8 hover:bg-emerald-50/10 transition-all group">
                    <div className="w-24 h-24 bg-gray-50 rounded-2xl overflow-hidden flex-shrink-0 border border-gray-100 group-hover:scale-105 transition-transform duration-500">
                      {item.image && <img src={cleanImageUrl(item.image)} alt={item.name} className="w-full h-full object-cover" />}
                    </div>
                    
                    <div className="flex-grow">
                      <h3 className="text-lg font-black text-gray-900 mb-0.5 leading-tight">
                        {item.name} {item.selectedPacketSize && `(${item.selectedPacketSize})`}
                      </h3>
                      <div className="flex items-center gap-1.5 mb-2">
                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Seller:</span>
                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100/50">
                          {item.sellerName && item.sellerName !== 'Zudo Official' 
                            ? item.sellerName 
                            : (item.sellerId?.businessName || item.sellerId?.name || item.sellerName || 'Zudo Official')}
                        </span>
                      </div>
                      {(() => {
                        const itemPricing = calculateItemPricing({ item, quantity: item.quantity, isB2B });
                        return (
                          <div className="flex flex-col items-end">
                            <div className="text-emerald-600 font-black text-xl tracking-tighter">
                              ₹{formatPrice(itemPricing.finalCustomerPrice)}
                            </div>
                            <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                              ₹{formatPrice(itemPricing.unitCustomerPrice)} / unit
                            </div>
                            <div className="text-[9px] font-bold text-gray-500 mt-1 bg-gray-50 px-2 py-0.5 rounded border border-gray-100">
                              Commission: ₹{formatPrice(itemPricing.totalCommission)}
                              {item.quantity > 1 && ` (₹${formatPrice(itemPricing.unitCommission)} × ${item.quantity})`}
                            </div>
                            {item.priceTiers?.some(t => item.quantity >= t.minQty) && (
                              <span className="text-[8px] font-black text-emerald-500 uppercase tracking-widest bg-emerald-50 px-1.5 py-0.5 rounded-md mt-1 border border-emerald-100">Bulk Applied</span>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6">
                      <div className="flex items-center bg-gray-50 dark:bg-white/5 rounded-2xl p-1.5 border border-gray-100 dark:border-white/10 shadow-inner">
                        <button 
                          onClick={() => onUpdateQuantity(item.id, -1)} 
                          className="w-10 h-10 rounded-xl bg-white dark:bg-emerald-600 text-gray-900 dark:text-white font-black shadow-sm hover:bg-emerald-600 hover:text-white transition-all active:scale-90"
                        >
                          -
                        </button>
                        <span className="w-12 text-center font-black text-gray-900 dark:text-white text-lg">{item.quantity}</span>
                        <button 
                          onClick={() => onUpdateQuantity(item.id, 1)} 
                          className="w-10 h-10 rounded-xl bg-white dark:bg-emerald-600 text-gray-900 dark:text-white font-black shadow-sm hover:bg-emerald-600 hover:text-white transition-all active:scale-90"
                        >
                          +
                        </button>
                      </div>
                      
                      <button 
                        onClick={() => onRemove(item.id)} 
                        className="w-12 h-12 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center hover:bg-red-500 hover:text-white transition-all shadow-sm hover:shadow-red-500/20 active:scale-90"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Coupons & Offers Section */}
            <div className="bg-white rounded-[2rem] shadow-xl shadow-emerald-900/5 border border-gray-100 p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Ticket size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-900">Coupons &amp; Discounts</h3>
                    <p className="text-xs font-bold text-gray-400">
                      Save more on your total cart product amount
                    </p>
                  </div>
                </div>

                {appliedCoupon ? (
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
                      <CheckCircle2 size={16} />
                      <span className="font-mono font-black text-sm">{appliedCoupon.code}</span>
                      <span className="text-xs font-black">(-₹{formatPrice(couponDiscount)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenCoupons}
                      className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-black text-xs uppercase tracking-wider transition-all"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-black text-xs uppercase tracking-wider transition-all"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenCoupons}
                    className="px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all active:scale-95"
                  >
                    <Tag size={15} /> Apply Coupon
                  </button>
                )}
              </div>

              {couponError && (
                <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={15} className="flex-shrink-0" />
                  <span>{couponError}</span>
                </div>
              )}

              {couponMessage && appliedCoupon && (
                <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-xs font-bold flex items-center gap-2">
                  <Sparkles size={15} className="flex-shrink-0" />
                  <span>{couponMessage}</span>
                </div>
              )}
            </div>
          </div>

          {/* Order Summary */}
          <div className="w-full lg:w-1/3">
            <div className="bg-white rounded-[2rem] shadow-2xl shadow-emerald-900/10 border border-gray-100 p-8 sticky top-32">
              <div className="flex items-center gap-3 mb-8">
                <div className="w-10 h-10 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600 shadow-inner">
                  <CreditCard size={20} />
                </div>
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">Order Summary</h2>
              </div>
              
              <div className="space-y-4 mb-6">
                <div className="flex justify-between text-gray-500 font-bold">
                  <span className="text-sm">Product Subtotal ({cartItems.length} items)</span>
                  <span className="text-gray-900 font-black">₹{formatPrice(subtotal)}</span>
                </div>
                <div className="flex justify-between text-gray-400 font-bold text-xs">
                  <span>Seller Base Subtotal</span>
                  <span>₹{formatPrice(cartSummary.totalSellerBase)}</span>
                </div>
                <div className="flex justify-between text-gray-400 font-bold text-xs">
                  <span>Platform Commission</span>
                  <span>+₹{formatPrice(cartSummary.totalCommission)}</span>
                </div>
                {cartSummary.totalGst > 0 && (
                  <div className="flex justify-between text-gray-400 font-bold text-xs">
                    <span>Applicable GST</span>
                    <span>+₹{formatPrice(cartSummary.totalGst)}</span>
                  </div>
                )}

                {appliedCoupon ? (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs font-black text-emerald-800">
                      <span className="flex items-center gap-1.5">
                        <Ticket size={13} /> Coupon ({appliedCoupon.code})
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="text-red-500 hover:text-red-700 text-[10px] uppercase tracking-wider font-black"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex justify-between items-center text-sm font-black text-emerald-700">
                      <span>Coupon Discount</span>
                      <span>-₹{formatPrice(couponDiscount)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-center pt-1">
                    <span className="text-sm font-bold text-gray-500">Coupon Discount</span>
                    <button
                      type="button"
                      onClick={handleOpenCoupons}
                      className="text-xs font-black text-emerald-600 hover:text-emerald-700 underline underline-offset-4"
                    >
                      Apply Coupon
                    </button>
                  </div>
                )}

                <div className="flex justify-between text-gray-500 font-bold">
                  <span className="text-sm">Delivery Charges</span>
                  <span className="text-gray-900">
                    {deliveryFee === 0 ? <span className="text-emerald-600 font-black uppercase text-xs tracking-widest">Free</span> : `₹${formatPrice(deliveryFee)}`}
                  </span>
                </div>
                {subtotal < 500 && (
                  <div className="text-[10px] font-black text-emerald-700 bg-emerald-50/50 p-4 rounded-2xl border border-emerald-100 text-center uppercase tracking-widest">
                    Add ₹{formatPrice(500 - subtotal)} more for Free Delivery!
                  </div>
                )}
              </div>

              <div className="border-t-2 border-dashed border-gray-100 pt-6 mb-8">
                <div className="flex justify-between items-end">
                  <span className="text-lg font-black text-gray-900">Final Payable</span>
                  <div className="text-right">
                    <span className="text-4xl font-black text-emerald-600 tracking-tighter">₹{formatPrice(total)}</span>
                    {appliedCoupon && (
                      <p className="text-[11px] text-emerald-600 font-black mt-0.5">
                        You saved ₹{formatPrice(couponDiscount)} with {appliedCoupon.code}
                      </p>
                    )}
                    <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mt-1">Inc. all taxes</p>
                  </div>
                </div>
              </div>

              {/* Dynamic Settings Info Card */}
              {bangaloreSchedule?.isBangalore && (
                <div className={`mb-5 p-4 rounded-2xl border ${
                  bangaloreSchedule.isBeforeCutoff
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50/80 border-amber-200 text-amber-900'
                }`}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                      <Clock size={12} /> Bangalore Delivery Schedule
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white/90 border border-black/5">
                      {bangaloreSchedule.deliveryDayLabel}
                    </span>
                  </div>
                  <p className="text-xs font-bold leading-snug mb-1.5">
                    {bangaloreSchedule.message}
                  </p>
                  <p className="text-xs font-black flex items-center gap-1.5">
                    <Calendar size={13} /> Expected Delivery: {bangaloreSchedule.expectedDeliveryDisplay}
                  </p>
                </div>
              )}

              <div className="mb-6 p-5 bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/10 rounded-2xl">
                <h4 className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-3 leading-none">
                  {isB2B ? 'B2B Wholesale Settings' : 'B2C Retail Settings'}
                </h4>
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                    <span>Minimum Bill Amount</span>
                    <span className="text-gray-900 dark:text-white font-black">₹{minBillingAmount}</span>
                  </div>
                </div>
              </div>

              {subtotal < minBillingAmount && (
                <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-2xl flex items-center gap-3 animate-pulse">
                  <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                  <p className="text-[10px] font-black text-red-600 uppercase tracking-widest leading-tight">
                    Minimum {isB2B ? 'B2B' : 'B2C'} order value is ₹{formatPrice(minBillingAmount)}. Add ₹{formatPrice(minBillingAmount - subtotal)} more.
                  </p>
                </div>
              )}

              <button 
                onClick={() => {
                  if (subtotal < minBillingAmount) {
                    alert(`${isB2B ? 'B2B' : 'B2C'} orders must be at least ₹${minBillingAmount}`);
                    return;
                  }
                  onNavigate('checkout');
                }}
                disabled={subtotal < minBillingAmount}
                className={`w-full ${subtotal < minBillingAmount ? 'bg-gray-400 cursor-not-allowed' : 'bg-[#107569] hover:bg-[#0d6359]'} text-white font-black py-5 rounded-2xl shadow-2xl shadow-emerald-900/20 transform hover:-translate-y-1 hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-3 group`}
              >
                Proceed to Checkout
                <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Coupons Selection Modal */}
      {couponModalOpen && (
        <div className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-[2rem] shadow-2xl overflow-hidden border border-gray-100 max-h-[88vh] flex flex-col">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-emerald-600 text-white">
              <div className="flex items-center gap-3">
                <Ticket size={22} />
                <div>
                  <h3 className="text-lg font-black leading-tight">Apply Coupon</h3>
                  <p className="text-[11px] font-bold text-emerald-100">Cart Product Subtotal: ₹{formatPrice(subtotal)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCouponModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-all"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Enter code manually */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponCodeInput}
                  onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  placeholder="Enter coupon code (e.g. MEGA20)"
                  className="flex-1 px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-emerald-600 outline-none font-mono font-black text-sm uppercase tracking-wider"
                />
                <button
                  type="button"
                  onClick={() => handleApplyCouponCode(couponCodeInput)}
                  disabled={Boolean(applyingCode) || !couponCodeInput.trim()}
                  className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 text-white font-black text-xs uppercase tracking-widest transition-all flex items-center gap-2"
                >
                  {applyingCode && applyingCode === couponCodeInput.trim() ? <Loader2 size={14} className="animate-spin" /> : null}
                  Apply
                </button>
              </div>

              {couponError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={15} className="flex-shrink-0" />
                  <span>{couponError}</span>
                </div>
              )}

              {couponsLoading ? (
                <div className="py-10 text-center text-gray-400">
                  <Loader2 size={28} className="animate-spin mx-auto mb-2 text-emerald-600" />
                  <p className="text-xs font-bold uppercase tracking-widest">Checking eligible offers...</p>
                </div>
              ) : (
                <>
                  {/* Eligible Offers */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black text-gray-500 uppercase tracking-widest">
                      Available Coupons ({availableCoupons.length})
                    </h4>

                    {availableCoupons.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-gray-50 border border-dashed border-gray-200 text-center text-xs font-bold text-gray-400">
                        No eligible coupons available for your current cart total.
                      </div>
                    ) : (
                      availableCoupons.map(c => {
                        const isCurrentlyApplied = appliedCoupon?.code === c.code;
                        return (
                          <div
                            key={c._id}
                            className={`p-4 rounded-2xl border-2 transition-all ${
                              isCurrentlyApplied
                                ? 'border-emerald-600 bg-emerald-50/50'
                                : 'border-gray-100 hover:border-emerald-200 bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-dashed border-emerald-400 text-emerald-700 font-mono font-black text-xs">
                                    {c.code}
                                  </span>
                                  <span className="text-sm font-black text-gray-900">{c.name}</span>
                                </div>
                                <p className="text-xs font-black text-emerald-600 mt-2">
                                  {c.discountType === 'percentage'
                                    ? `${c.discountValue}% OFF${c.maxDiscountAmount ? ` (Up to ₹${formatPrice(c.maxDiscountAmount)})` : ''}`
                                    : `₹${formatPrice(c.discountValue)} Flat OFF`}
                                  {' '}• Min. Purchase ₹{formatPrice(c.minPurchaseAmount)}
                                </p>
                                {c.description && (
                                  <p className="text-xs text-gray-500 font-medium mt-1">{c.description}</p>
                                )}
                                <p className="text-[11px] font-bold text-emerald-700 mt-1.5">
                                  Save ₹{formatPrice(c.estimatedDiscount)} on this cart • Valid till {new Date(c.expiryDate).toLocaleDateString('en-IN')}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleApplyCouponCode(c.code)}
                                disabled={Boolean(applyingCode) || isCurrentlyApplied}
                                className={`px-4 py-2 rounded-xl font-black text-xs uppercase tracking-wider flex-shrink-0 transition-all ${
                                  isCurrentlyApplied
                                    ? 'bg-emerald-100 text-emerald-700 cursor-default'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20'
                                }`}
                              >
                                {applyingCode === c.code ? 'Applying...' : isCurrentlyApplied ? 'Applied' : 'Apply'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Ineligible Active Coupons (Shown clearly with reason, cannot be applied) */}
                  {ineligibleCoupons.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h4 className="text-xs font-black text-gray-400 uppercase tracking-widest">
                        More Offers (Not Eligible Yet)
                      </h4>
                      {ineligibleCoupons.map(c => (
                        <div key={c._id} className="p-4 rounded-2xl border border-gray-100 bg-gray-50/70 opacity-75">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2.5 py-0.5 rounded-lg bg-gray-200 text-gray-700 font-mono font-black text-xs">
                                  {c.code}
                                </span>
                                <span className="text-xs font-black text-gray-700">{c.name}</span>
                              </div>
                              <p className="text-[11px] font-bold text-gray-500 mt-1">
                                {c.discountType === 'percentage'
                                  ? `${c.discountValue}% OFF${c.maxDiscountAmount ? ` (Max ₹${formatPrice(c.maxDiscountAmount)})` : ''}`
                                  : `₹${formatPrice(c.discountValue)} OFF`}
                                {' '}• Min. Purchase ₹{formatPrice(c.minPurchaseAmount)}
                              </p>
                              <p className="text-[11px] font-bold text-amber-700 mt-1">{c.reason}</p>
                            </div>
                            <span className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-500 font-black text-[10px] uppercase tracking-wider flex-shrink-0">
                              Locked
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Dynamically loads Razorpay Checkout SDK only when payment is initiated,
 * keeping initial page load fast.
 */
let razorpayLoadPromise: Promise<boolean> | null = null;

export const loadRazorpayCheckoutScript = (): Promise<boolean> => {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as any).Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    const timer = setTimeout(() => {
      if (!(window as any).Razorpay) {
        razorpayLoadPromise = null;
        resolve(false);
      }
    }, 10000);
    script.onload = () => {
      clearTimeout(timer);
      resolve(Boolean((window as any).Razorpay));
    };
    script.onerror = () => {
      clearTimeout(timer);
      razorpayLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
};

export const isUsableRazorpayKey = (keyId?: string): boolean => {
  const clean = String(keyId || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (lower.includes('dummy') || lower.includes('placeholder') || lower.includes('xxxxxxxx')) {
    return false;
  }
  return clean.startsWith('rzp_test_') || clean.startsWith('rzp_live_');
};

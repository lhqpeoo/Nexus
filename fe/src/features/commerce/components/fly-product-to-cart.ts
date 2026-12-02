export function flyProductToCart(button: HTMLButtonElement | null): void {
  if (!button?.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const productImage = button.closest('[data-ui~="catalog-card"]')?.querySelector<HTMLImageElement>('[data-ui~="catalog-image"] img');
  const cart = document.querySelector<HTMLElement>('[data-cart-flight-target]');
  if (!productImage?.complete || !productImage.naturalWidth || !cart || typeof cart.animate !== 'function') return;

  const imageRect = productImage.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  const cartRect = cart.getBoundingClientRect();
  if (!cartRect.width || !cartRect.height) return;

  const imageCenterY = imageRect.top + imageRect.height / 2;
  const origin = imageCenterY > 0 && imageCenterY < window.innerHeight ? imageRect : buttonRect;
  const x = origin.left + origin.width / 2;
  const y = origin.top + origin.height / 2;
  const dx = cartRect.left + cartRect.width / 2 - x;
  const dy = cartRect.top + cartRect.height / 2 - y;

  const thumbnail = document.createElement('img');
  thumbnail.src = productImage.currentSrc || productImage.src;
  thumbnail.alt = '';
  thumbnail.setAttribute('aria-hidden', 'true');
  thumbnail.className = 'pointer-events-none fixed z-[120] size-16 rounded-xl border-2 border-white object-cover shadow-lg';
  thumbnail.style.left = `${x - 32}px`;
  thumbnail.style.top = `${y - 32}px`;
  document.body.append(thumbnail);

  const flight = thumbnail.animate([
    { transform: 'translate(0, 0) scale(.85)', opacity: 1 },
    { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 50}px) scale(.65)`, offset: 0.55, opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) scale(.15)`, opacity: 0 },
  ], { duration: 800, easing: 'cubic-bezier(.25,.7,.35,1)' });

  void flight.finished.then(() => {
    thumbnail.remove();
    if (cart.isConnected) cart.animate([{ scale: 1 }, { scale: 1.2 }, { scale: 1 }], { duration: 220, easing: 'ease-out' });
  }, () => thumbnail.remove());
}

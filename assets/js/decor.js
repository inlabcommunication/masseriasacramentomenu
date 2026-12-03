/* Decorazioni natalizie: filo di luci e neve. */
export function lights(box) {
  if (!box) return;
  const cols = ['#D4A93F', '#C42B35', '#2F7A4E', '#E8B84A', '#B3242D', '#3E8E62'];
  const W = 1200, n = 26;
  let bulbs = '', path = 'M0,8';
  for (let i = 0; i <= n; i++) {
    const x = (W / n) * i, y = 8 + Math.sin((i / n) * Math.PI * 6) * 6 + 14;
    path += ` Q${x - W / n / 2},${y + 10} ${x},${y}`;
    const c = cols[i % cols.length];
    if (i > 0 && i < n) bulbs += `<ellipse class="bulb" cx="${x}" cy="${y + 7}" rx="4.5" ry="7" fill="${c}" style="filter:drop-shadow(0 0 5px ${c});animation-delay:${(i % 5) * 0.4}s"/>`;
  }
  box.innerHTML = `<svg viewBox="0 0 ${W} 60" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" stroke="#2F4A3A" stroke-width="1.6" fill="none"/>${bulbs}</svg>`;
}

export function snow(box, n) {
  if (!box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  n = n || (window.innerWidth < 600 ? 22 : 45);
  for (let i = 0; i < n; i++) {
    const f = document.createElement('span');
    f.className = 'flake';
    const s = 2 + Math.random() * 4;
    f.style.width = f.style.height = s + 'px';
    f.style.left = Math.random() * 100 + '%';
    f.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
    f.style.animationDuration = (9 + Math.random() * 10) + 's';
    f.style.animationDelay = (-Math.random() * 18) + 's';
    box.appendChild(f);
  }
}

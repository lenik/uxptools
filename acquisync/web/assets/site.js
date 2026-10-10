(() => {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  const onMove = (e) => {
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    hero.style.setProperty("--tilt-x", `${x * 4}px`);
    hero.style.setProperty("--tilt-y", `${y * 3}px`);
  };
  hero.addEventListener("pointermove", onMove, { passive: true });
})();

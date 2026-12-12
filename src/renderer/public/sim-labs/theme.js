/* Gold fill on the labs' sliders up to the thumb. The labs also set slider values from code, which
   fires no event, so the fill is checked a few times a second (only changed sliders are written). */
const last = new WeakMap()
const paint = () => {
  for (const i of document.querySelectorAll('input[type=range]')) {
    const key = i.value + '|' + i.min + '|' + i.max
    if (last.get(i) === key) continue
    last.set(i, key)
    i.style.setProperty('--fill', ((i.value - i.min) / (i.max - i.min || 1)) * 100 + '%')
  }
}
addEventListener('input', paint)
setInterval(paint, 250)
paint()

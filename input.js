(function (root) {
  // Some browser extensions and accessibility tools dispatch keyboard-like events
  // without KeyboardEvent.key. Ignore those rather than interrupting gameplay.
  function keyboardKey(event) {
    const key = event?.key;
    if (typeof key !== 'string') return null;
    return key.length === 1 ? key.toLowerCase() : key;
  }
  if (typeof module !== 'undefined') module.exports = { keyboardKey };
  else root.keyboardKey = keyboardKey;
})(typeof window !== 'undefined' ? window : globalThis);

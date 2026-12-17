// ---- input: pointer gestures, keyboard routing, hidden text field for typing ----
const Input = {
  ta: null, active: null, lastDown: null, press: null, coarse: false, lastSel: [-1, -1],
  init(cv) {
    this.coarse = !!(globalThis.matchMedia && matchMedia('(pointer: coarse)').matches);
    const ta = document.createElement('textarea');
    ta.setAttribute('autocapitalize', 'off'); ta.setAttribute('autocomplete', 'off'); ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('spellcheck', 'false'); ta.setAttribute('aria-label', 'text input');
    ta.id = 'navi-input';
    Object.assign(ta.style, { position: 'fixed', left: '0px', top: '0px', width: '2px', height: '18px', opacity: '0', fontSize: '16px', border: '0', padding: '0', margin: '0', resize: 'none', outline: 'none', background: 'transparent', color: 'transparent', caretColor: 'transparent', zIndex: '2', overflow: 'hidden', whiteSpace: 'pre' });
    document.body.appendChild(ta); this.ta = ta;
    ta.addEventListener('input', () => { if (this.active) { this.active.onInput(ta.value, ta.selectionStart, ta.selectionEnd); SND.click(); } });
    ta.addEventListener('keydown', e => {
      if (this.globalKey(e)) return;
      if (e.key === 'Escape') { this.blurEditor(); WM.closeMenu(); e.preventDefault(); return; }
      if (this.active && this.active.onKey && this.active.onKey(e)) e.preventDefault();
    });
    ta.addEventListener('blur', () => { if (this.active && !this.refocusing) { const a = this.active; this.active = null; a.onBlur && a.onBlur(); } });

    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => this.pdown(e));
    cv.addEventListener('pointermove', e => this.pmove(e));
    cv.addEventListener('pointerup', e => this.pup(e));
    cv.addEventListener('pointercancel', e => this.pup(e, true));
    cv.addEventListener('contextmenu', e => e.preventDefault());
    DISK.install(cv);
    cv.addEventListener('wheel', e => { e.preventDefault(); if (SAVER.on) { SAVER.stop(); return; } if (BOOT.phase === 'up' && KEYS.isSuper(e)) { KEYS.wheel(e.deltaY); return; } const p = CRT.toLogical(e.clientX, e.clientY); WM.wheel(p.x, p.y, e.deltaY); }, { passive: false });
    addEventListener('keydown', e => { if (e.target === ta) return; if (this.globalKey(e)) return; if (WM.key(e)) e.preventDefault(); });
    addEventListener('keyup', e => { if (KEYS.keyup(e)) e.preventDefault(); }, true);
    addEventListener('blur', () => KEYS.release());
  },
  interacted() { K.lastInput = performance.now(); K.idleNoted = false; if (!SND.started) SND.start(); },
  globalKey(e) {
    if (SAVER.on) { if (!/^(Alt|Meta|Control|Shift|OS)$/.test(e.key)) SAVER.wake(); this.interacted(); e.preventDefault(); return true; }
    this.interacted();
    if (BOOT.phase !== 'up') { BOOT.skip(); e.preventDefault(); return true; }
    if (KEYS.key(e)) { e.preventDefault(); return true; }
    if (WM.menu && e.target === this.ta && WM.key(e)) { e.preventDefault(); return true; }
    const m = /^F(\d+)$/.exec(e.key);
    if (m && SHELL.fkey(+m[1])) { e.preventDefault(); return true; }
    return false;
  },
  pdown(e) {
    if (SAVER.on) { SAVER.stop(); this.interacted(); e.preventDefault(); this.press = null; return; }
    this.interacted();
    if (BOOT.phase !== 'up') { BOOT.skip(); return; }
    e.preventDefault();
    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
    const p = CRT.toLogical(e.clientX, e.clientY);
    const now = performance.now();
    const ld = this.lastDown;
    const dbl = !!(ld && now - ld.t < 380 && Math.abs(ld.x - p.x) < 8 && Math.abs(ld.y - p.y) < 8 && e.button === 0);
    this.lastDown = dbl ? null : { t: now, x: p.x, y: p.y };
    const touch = e.pointerType !== 'mouse';
    this.press = { id: e.pointerId, x0: p.x, y0: p.y, moved: false, touch, menuFired: false };
    const sup = !touch && KEYS.isSuper(e);
    if (sup && (e.button === 0 || e.button === 2)) { KEYS.used = true; WM.pointer('down', p.x, p.y, { dbl: false, touch, button: e.button, sup: true }); return; }
    if (e.button === 2) { WM.pointer('menu', p.x, p.y, { touch }); this.press.menuFired = true; return; }
    if (touch) this.press.timer = setTimeout(() => { if (this.press && !this.press.moved) { this.press.menuFired = true; WM.pointer('cancel', p.x, p.y, {}); WM.pointer('menu', p.x, p.y, { touch: true }); } }, 520);
    WM.pointer('down', p.x, p.y, { dbl, touch, button: e.button });
  },
  pmove(e) {
    const p = CRT.toLogical(e.clientX, e.clientY);
    if (SAVER.on) { if (e.pointerType === 'mouse' || !e.pointerType) SAVER.wake(p.x, p.y); return; }
    K.lastInput = performance.now();
    const pr = this.press;
    if (pr && pr.id === e.pointerId) {
      if (Math.abs(p.x - pr.x0) > 6 || Math.abs(p.y - pr.y0) > 6) { pr.moved = true; clearTimeout(pr.timer); }
      if (!pr.menuFired) WM.pointer('drag', p.x, p.y, {});
    } else WM.pointer('hover', p.x, p.y, {});
  },
  pup(e, cancel) {
    const pr = this.press; if (!pr || pr.id !== e.pointerId) return;
    clearTimeout(pr.timer); this.press = null;
    const p = CRT.toLogical(e.clientX, e.clientY);
    if (!pr.menuFired) WM.pointer(cancel ? 'cancel' : 'up', p.x, p.y, {});
    // touch: focus the hidden field inside the gesture so the keyboard opens
    if (this.active && document.activeElement !== this.ta) this.ta.focus({ preventScroll: true });
  },
  // editors call this to take the keyboard
  focusEditor(ed) {
    if (this.active && this.active !== ed) { const a = this.active; this.active = null; a.onBlur && a.onBlur(); }
    this.active = ed;
    const ta = this.ta;
    if (ta.value !== ed.value) ta.value = ed.value;
    try { ta.setSelectionRange(ed.s, ed.e); } catch (_) {}
    this.refocusing = true; ta.focus({ preventScroll: true }); this.refocusing = false;
    this.lastSel = [ed.s, ed.e];
  },
  setSel(ed, s, e) { if (this.active === ed) { try { this.ta.setSelectionRange(s, e); } catch (_) {} this.lastSel = [s, e]; } },
  setValue(ed, v) { if (this.active === ed && this.ta.value !== v) this.ta.value = v; },
  blurEditor() { const a = this.active; this.active = null; if (a) { a.onBlur && a.onBlur(); } if (document.activeElement === this.ta) this.ta.blur(); },
  poll() {
    const a = this.active; if (!a) return;
    const ta = this.ta;
    if (ta.selectionStart !== this.lastSel[0] || ta.selectionEnd !== this.lastSel[1]) {
      this.lastSel = [ta.selectionStart, ta.selectionEnd];
      a.onSel && a.onSel(ta.selectionStart, ta.selectionEnd);
    }
    const c = a.caretScreen && a.caretScreen();
    if (c) { const s = CRT.toClient(c.x, c.y); ta.style.left = Math.round(clamp(s.x, 0, innerWidth - 4)) + 'px'; ta.style.top = Math.round(clamp(s.y, 0, innerHeight - 20)) + 'px'; }
  },
  insertText(text) {
    const ta = this.ta;
    let ok = false;
    try { ok = document.execCommand && document.execCommand('insertText', false, text); } catch (_) {}
    if (!ok) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
  },
};

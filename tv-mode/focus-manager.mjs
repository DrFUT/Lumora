function available(entry) {
  const el = entry?.el;
  return !!el && el.isConnected !== false && !el.disabled && !el.hidden;
}

function center(entry) {
  const rect = entry.el.getBoundingClientRect?.() || { left: 0, top: 0, width: 0, height: 0 };
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export class FocusManager {
  #items = new Map();
  #active = null;
  #scopes = [];
  #scrollY;

  constructor({ getScrollY = () => globalThis.scrollY || 0, scrollTo = (value) => globalThis.scrollTo?.({ top: value, behavior: 'auto' }) } = {}) {
    this.#scrollY = { get: getScrollY, set: scrollTo };
  }

  register(el, meta) {
    if (!meta?.focusId || !meta.groupId) throw new TypeError('focusId and groupId are required');
    el.setAttribute?.('data-focus-id', meta.focusId);
    el.setAttribute?.('data-focus-group', meta.groupId);
    this.#items.set(meta.focusId, { el, meta: { ...meta } });
    return () => this.#items.delete(meta.focusId);
  }

  activeId() { return this.#active; }

  #inScope(entry) {
    const scope = this.#scopes.at(-1);
    return !scope || entry.meta.groupId === scope.scopeId || entry.meta.focusScope === scope.scopeId;
  }

  focus(focusId, source = 'default') {
    const entry = this.#items.get(focusId);
    if (!available(entry) || !this.#inScope(entry)) return false;
    this.#active = focusId;
    entry.el.focus?.({ preventScroll: true });
    entry.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    entry.lastSource = source;
    return true;
  }

  move(direction, source = 'keyboard') {
    const current = this.#items.get(this.#active);
    if (!available(current)) return false;
    const explicit = current.meta.neighbors?.[direction];
    if (explicit && this.focus(explicit, source)) return true;
    const origin = center(current);
    const candidates = [...this.#items.entries()].filter(([id, entry]) =>
      id !== this.#active && available(entry) && this.#inScope(entry) && entry.meta.groupId === current.meta.groupId);
    const directional = candidates.filter(([, entry]) => {
      const point = center(entry);
      if (direction === 'left') return point.x < origin.x;
      if (direction === 'right') return point.x > origin.x;
      if (direction === 'up') return point.y < origin.y;
      return point.y > origin.y;
    });
    directional.sort((a, b) => {
      const pa = center(a[1]); const pb = center(b[1]);
      const da = Math.hypot(pa.x - origin.x, pa.y - origin.y);
      const db = Math.hypot(pb.x - origin.x, pb.y - origin.y);
      return da - db;
    });
    return directional.length ? this.focus(directional[0][0], source) : false;
  }

  pushScope(scopeId, initialFocusId) {
    this.#scopes.push({ scopeId, initialFocusId, openerFocusId: this.#active });
    return this.focus(initialFocusId, 'default');
  }

  popScope(scopeId) {
    const current = this.#scopes.at(-1);
    if (!current || current.scopeId !== scopeId) return false;
    this.#scopes.pop();
    return current.openerFocusId ? this.focus(current.openerFocusId, 'restore') : true;
  }

  snapshot(_route) { return { focusId: this.#active, scrollY: this.#scrollY.get() }; }

  restore(_route, snapshot = {}) {
    if (snapshot.focusId && this.focus(snapshot.focusId, 'restore')) {
      if (Number.isFinite(snapshot.scrollY)) this.#scrollY.set(snapshot.scrollY);
      return true;
    }
    const group = snapshot.focusId ? this.#items.get(snapshot.focusId)?.meta.groupId : null;
    const fallback = [...this.#items.entries()].find(([, entry]) => available(entry) && this.#inScope(entry) && (!group || entry.meta.groupId === group));
    if (!fallback) return false;
    this.focus(fallback[0], 'default');
    if (Number.isFinite(snapshot.scrollY)) this.#scrollY.set(snapshot.scrollY);
    return true;
  }
}

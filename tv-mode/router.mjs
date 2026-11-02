function copy(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function routeKey(route) {
  if (!route || typeof route !== 'object') return 'home';
  switch (route.kind) {
    case 'category': return `category:${route.mediaKind}`;
    case 'library': return `library:${route.query || ''}:${JSON.stringify(route.filters || {})}:${route.sort || ''}`;
    case 'detail': return `detail:${route.workId}`;
    case 'settings': return `settings:${route.section || ''}`;
    default: return 'home';
  }
}

export class Router {
  #routes;
  #modals = [];
  #listeners = new Set();

  constructor(initial = { kind: 'home' }) {
    this.#routes = [{ route: copy(initial), snapshotKey: routeKey(initial), enteredAt: Date.now() }];
  }

  current() { return copy(this.#routes.at(-1).route); }
  routeStack() { return this.#routes.map((entry) => copy(entry)); }
  modalStack() { return this.#modals.map((entry) => copy(entry)); }
  snapshot() {
    const entry = this.#routes.at(-1);
    return { route: copy(entry.route), snapshotKey: entry.snapshotKey };
  }

  push(route) {
    this.#routes.push({ route: copy(route), snapshotKey: routeKey(route), enteredAt: Date.now() });
    this.#emit();
  }

  replace(route) {
    this.#routes[this.#routes.length - 1] = { route: copy(route), snapshotKey: routeKey(route), enteredAt: Date.now() };
    this.#emit();
  }

  restore(route) { this.replace(route); }

  back() {
    if (this.#modals.length) return this.closeModal();
    if (this.#routes.length > 1) {
      this.#routes.pop();
      this.#emit();
      return true;
    }
    return false;
  }

  openModal(entry) { this.#modals.push(copy(entry)); this.#emit(); }
  closeModal() {
    if (!this.#modals.length) return false;
    this.#modals.pop();
    this.#emit();
    return true;
  }

  onChange(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  #emit() { const current = this.current(); for (const listener of this.#listeners) listener(current); }
}

export { routeKey };

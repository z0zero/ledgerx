import type { Session, UserProfile } from "@/lib/api/types";

/** Something that a refresh found out and that the user of this tab did not ask for. */
export interface SessionEvent {
  type: "account-changed" | "expired";
  /** Who is signed in now, or whose session expired. */
  user: UserProfile;
}

/** Keeps the access token in memory only. A reload gets a new one with the refresh cookie. */
class SessionStore {
  #session: Session | null = null;
  readonly #listeners = new Set<(event: SessionEvent) => void>();

  get current() {
    return this.#session;
  }

  /** The user signed in. */
  open(session: Session) {
    this.#session = session;
  }

  /** The user signed out. */
  close() {
    this.#session = null;
  }

  /** The answer of a refresh. All tabs share one cookie, so by now it may belong to another account. */
  renew(session: Session) {
    const previous = this.#session;
    this.#session = session;
    if (previous && previous.user.id !== session.user.id) {
      this.#publish({ type: "account-changed", user: session.user });
    }
  }

  /** The refresh was refused, the session is over. */
  expire() {
    const previous = this.#session;
    this.#session = null;
    if (previous) {
      this.#publish({ type: "expired", user: previous.user });
    }
  }

  subscribe(listener: (event: SessionEvent) => void) {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #publish(event: SessionEvent) {
    this.#listeners.forEach((listener) => listener(event));
  }
}

export const sessionStore = new SessionStore();

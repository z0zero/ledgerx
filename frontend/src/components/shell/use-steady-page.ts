import { useEffect, type RefObject } from "react";

/** Browsers round positions. The differences must not add up when panels are opened and closed again and again. */
const ROUNDING = 2;

/** Where an element is in the window, and how far the page is scrolled there. */
interface Place {
  element: Element;
  top: number;
  scrollY: number;
}

/** Undefined for an element that is out of sight, because nobody would notice that it moves. */
function placeOf(element: Element | undefined): Place | undefined {
  if (!element) {
    return undefined;
  }
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight ? { element, top, scrollY: window.scrollY } : undefined;
}

/** Whether the shell is still making room for a panel, or taking it back. The style sheet says how long that takes. */
function isDocking() {
  return document
    .getAnimations()
    .some((animation) => "transitionProperty" in animation && animation.transitionProperty === "--docked");
}

/**
 * A docked panel makes the page smaller and narrower, so whatever is further down moves. The page scrolls along: what was
 * pressed to open the panel stays under the pointer, and closing the panel leads back to the same place.
 *
 * Browsers only do that by themselves when content is added, not when all distances change.
 */
export function useSteadyPage(mainRef: RefObject<HTMLElement | null>, dock: HTMLElement | null) {
  useEffect(() => {
    const main = mainRef.current;
    if (!main || !dock) {
      return;
    }
    let isDocked = dock.hasChildNodes();
    let pressed: Element | undefined;
    let opened: Place | undefined;
    let settledAt = 0;
    let frame = 0;

    function handleClick({ target }: MouseEvent) {
      pressed = target instanceof Element ? target : undefined;
    }

    function hold({ element, top, scrollY }: Place) {
      function follow() {
        if (!element.isConnected) {
          return;
        }
        const target = window.scrollY + element.getBoundingClientRect().top - top;
        const next = Math.abs(target - scrollY) < ROUNDING ? scrollY : target;
        if (next !== window.scrollY) {
          window.scrollTo(0, next);
        }
        settledAt = window.scrollY;
        if (isDocking()) {
          frame = requestAnimationFrame(follow);
        }
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    }

    // Runs before the transition begins, so everything still is where it was. With reduced motion it is very short, but still there.
    const observer = new MutationObserver(() => {
      if (dock.hasChildNodes() === isDocked) {
        return;
      }
      isDocked = !isDocked;
      let place = placeOf(pressed);
      if (isDocked) {
        opened = place;
        settledAt = window.scrollY;
      } else if (window.scrollY === settledAt) {
        // Nobody has scrolled since the panel was opened.
        place = opened;
      }
      if (place) {
        hold(place);
      }
    });

    main.addEventListener("click", handleClick, true);
    observer.observe(dock, { childList: true });
    return () => {
      main.removeEventListener("click", handleClick, true);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [mainRef, dock]);
}

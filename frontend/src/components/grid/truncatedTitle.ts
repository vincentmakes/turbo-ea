/**
 * The hover rule behind `TruncatedText`, for an element that draws its own
 * ellipsis (the Inventory Name link): a mouse-enter handler that sets the
 * native `title` to `text` while the element's content is cut
 * (`isCutOff`) and removes it otherwise. Plain grid cells get the same rule
 * from the wrapper delegate in `cellHoverTitle.ts`.
 */
import type { MouseEvent } from "react";

/**
 * Is the element's content cut by its own width? Text that wraps (a
 * wrap-text / auto-height cell) grows downwards instead, so it is never cut
 * by this rule.
 */
export function isCutOff(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth;
}

export function titleWhenTruncated(text: string) {
  return (event: MouseEvent<HTMLElement>) => {
    const el = event.currentTarget;
    if (text && isCutOff(el)) el.title = text;
    else el.removeAttribute("title");
  };
}

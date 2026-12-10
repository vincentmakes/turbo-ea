/**
 * The hover rule behind `TruncatedText`, for an element that draws its own
 * ellipsis (the Inventory Name link): a mouse-enter handler that sets the
 * native `title` to `text` while the element's content is cut
 * (`scrollWidth > clientWidth`) and removes it otherwise.
 */
import type { MouseEvent } from "react";

export function titleWhenTruncated(text: string) {
  return (event: MouseEvent<HTMLElement>) => {
    const el = event.currentTarget;
    if (text && el.scrollWidth > el.clientWidth) el.title = text;
    else el.removeAttribute("title");
  };
}

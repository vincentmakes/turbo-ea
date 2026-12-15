/**
 * The mandatory built-in attributes (#1527) still empty on a card, for the
 * card page's warning banner: the server's `blocked_by_required_builtins`
 * from `GET /cards/{id}/data-quality`, never recomputed here — the client does
 * not hold the card's stakeholders, nor which roles count for data quality.
 *
 * Fetched only when the card's type marks at least one built-in mandatory, so
 * a type without the setting costs no request. Fetched afresh on every new
 * card object the page receives (a save, a subtype change, the Stakeholders
 * tab's reload after an assignment or a removal, a live re-read): whichever of
 * them filled or emptied a built-in, the list follows. Until the answer for
 * the current card arrives, the last one shown for it stays; one fetched for
 * another card is never shown.
 */
import { useState } from "react";
import { useApiQuery } from "@/hooks/useApiQuery";
import { requiredBuiltinsOf } from "@/lib/requiredBuiltins";
import type { Card, CardType, DataQualityBreakdown } from "@/types";

const NONE: string[] = [];

interface Tagged {
  cardId: string;
  keys: string[];
}

export function useBlockedBuiltins(card: Card, cardType: CardType | undefined): string[] {
  const anyRequired = requiredBuiltinsOf(cardType?.section_config).length > 0;

  // Bumped on every new card object, adjusted during render.
  const [seen, setSeen] = useState({ card, revision: 0 });
  if (seen.card !== card) setSeen({ card, revision: seen.revision + 1 });

  const cardId = card.id;
  const query = useApiQuery<DataQualityBreakdown, Tagged>(
    anyRequired ? `/cards/${cardId}/data-quality` : null,
    {
      refetchKey: seen.revision,
      select: (raw) => ({ cardId, keys: raw.blocked_by_required_builtins ?? NONE }),
    },
  );
  const data = query.data;
  return anyRequired && data && data.cardId === cardId ? data.keys : NONE;
}

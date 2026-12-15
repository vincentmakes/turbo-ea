/**
 * What a card's type requires that the card still lacks (#1527), beyond its
 * own required fields, for the card page's warning banner: the mandatory
 * built-in attributes still empty (`blocked_by_required_builtins`) and the
 * required stakeholder roles nobody holds (`blocked_by_required_roles`), both
 * from `GET /cards/{id}/data-quality`, never recomputed here — the client
 * does not hold the card's stakeholders.
 *
 * Fetched only when the card's type can be missing one: it marks a built-in
 * mandatory that can apply on it (`effectiveRequiredBuiltins`), or it has a
 * required, non-archived stakeholder role (`required_stakeholder_roles`). A
 * type with neither — or whose listed built-ins can never apply: Description
 * or Lifecycle with that section hidden, Subtype with no subtypes — costs no
 * request; the server would answer `[]` there every time. Fetched afresh on
 * every new card object the page receives (a save, a subtype change, the
 * Stakeholders tab's reload after an assignment or a removal, a live
 * re-read): whichever of them filled or emptied something, the lists follow.
 * Until the answer for the current card arrives, the last one shown for it
 * stays; one fetched for another card is never shown.
 */
import { useState } from "react";
import { useApiQuery } from "@/hooks/useApiQuery";
import { effectiveRequiredBuiltins } from "@/lib/requiredBuiltins";
import { customSectionsOf, makeSectionConfigReader } from "@/features/cards/sectionConfig";
import type { Card, CardType, DataQualityBreakdown, DataQualityRequiredRole } from "@/types";

export interface BlockedRequired {
  /** Mandatory built-ins still empty, canonical order. */
  builtins: string[];
  /** Required stakeholder roles nobody holds, the type's role order. */
  roles: DataQualityRequiredRole[];
}

const NONE: BlockedRequired = { builtins: [], roles: [] };

interface Tagged extends BlockedRequired {
  cardId: string;
}

/** Whether a card of `cardType` can be missing a mandatory built-in or a
 * required stakeholder role — whether asking the server can answer anything. */
export function typeCanBlockRequired(cardType: CardType | undefined): boolean {
  if (!cardType) return false;
  if ((cardType.required_stakeholder_roles?.length ?? 0) > 0) return true;
  // The card page's own "hidden" rule, as the admin panel reads it.
  return (
    effectiveRequiredBuiltins(cardType.section_config, {
      hasSubtypes: (cardType.subtypes?.length ?? 0) > 0,
      sectionHidden: makeSectionConfigReader(
        cardType.section_config,
        customSectionsOf(cardType.fields_schema),
      ).hidden,
    }).length > 0
  );
}

export function useBlockedRequired(card: Card, cardType: CardType | undefined): BlockedRequired {
  const ask = typeCanBlockRequired(cardType);

  // Bumped on every new card object, adjusted during render.
  const [seen, setSeen] = useState({ card, revision: 0 });
  if (seen.card !== card) setSeen({ card, revision: seen.revision + 1 });

  const cardId = card.id;
  const query = useApiQuery<DataQualityBreakdown, Tagged>(
    ask ? `/cards/${cardId}/data-quality` : null,
    {
      refetchKey: seen.revision,
      select: (raw) => ({
        cardId,
        builtins: raw.blocked_by_required_builtins ?? NONE.builtins,
        roles: raw.blocked_by_required_roles ?? NONE.roles,
      }),
    },
  );
  const data = query.data;
  // The tagged answer itself (a stable object), never one fetched for another card.
  return ask && data && data.cardId === cardId ? data : NONE;
}

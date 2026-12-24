import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";
import { codeItem, communityItem } from "@/test/fixtures/community";

import {
  CommunityActionButton,
  type CommunityHandlers,
  CommunityStateChip,
  TierChip,
} from "./CommunityActions";

const es = i18n.getFixedT("es", "admin");
const en = i18n.getFixedT("en", "admin");

function handlers(over: Partial<CommunityHandlers> = {}): CommunityHandlers {
  return { onInstall: vi.fn(), onTrust: vi.fn(), busyKey: null, isWorking: false, ...over };
}

async function inSpanish() {
  await act(async () => {
    await i18n.changeLanguage("es");
  });
}

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

/** The label has its own Spanish text, so English on screen is a miss. */
function translated(key: string, opts?: Record<string, string>) {
  const text = es(key, opts);
  expect(text).not.toBe(en(key, opts));
  return text;
}

describe("CommunityStateChip", () => {
  it("renders nothing for an entry not installed here", () => {
    const { container } = render(<CommunityStateChip item={communityItem()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names the installed version, and an update when one is offered", () => {
    const { rerender } = render(
      <CommunityStateChip item={communityItem({ installed_version: "1.0.0" })} />,
    );
    expect(screen.getByText("Installed 1.0.0")).toBeInTheDocument();
    rerender(
      <CommunityStateChip
        item={communityItem({ installed_version: "1.0.0", update_available: true })}
      />,
    );
    expect(screen.getByText("Installed 1.0.0 · update available")).toBeInTheDocument();
  });

  it("reads both states from the viewer's language", async () => {
    const version = { version: "1.0.0" };
    const installed = translated("extensions.store.installedChip", version);
    const update = translated("extensions.store.installedUpdateChip", version);
    await inSpanish();
    const { rerender } = render(
      <CommunityStateChip item={communityItem({ installed_version: "1.0.0" })} />,
    );
    expect(screen.getByText(installed)).toBeInTheDocument();
    rerender(
      <CommunityStateChip
        item={communityItem({ installed_version: "1.0.0", update_available: true })}
      />,
    );
    expect(screen.getByText(update)).toBeInTheDocument();
  });
});

describe("TierChip", () => {
  it("reads both tiers and their hints from the viewer's language", async () => {
    const data = translated("extensions.community.tierData");
    const dataHint = translated("extensions.community.tierDataHint");
    const full = translated("extensions.community.tierFull");
    const fullHint = translated("extensions.community.tierFullHint");
    await inSpanish();
    const user = userEvent.setup();
    const { rerender } = render(<TierChip item={communityItem()} />);
    await user.hover(screen.getByText(data));
    expect(await screen.findByRole("tooltip", { name: dataHint })).toBeInTheDocument();
    await user.unhover(screen.getByText(data));

    rerender(<TierChip item={codeItem()} />);
    await user.hover(screen.getByText(full));
    expect(await screen.findByRole("tooltip", { name: fullHint })).toBeInTheDocument();
  });
});

describe("CommunityActionButton", () => {
  it("renders nothing for an entry installed at the listed version", () => {
    const { container } = render(
      <CommunityActionButton
        item={communityItem({ installed_version: "1.2.0" })}
        handlers={handlers()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("installs with a download icon, and fills the width only when asked", async () => {
    const user = userEvent.setup();
    const h = handlers();
    const item = communityItem();
    const { rerender } = render(<CommunityActionButton item={item} handlers={h} />);
    const button = screen.getByRole("button", { name: /Install$/ });
    expect(button).toHaveTextContent(/^downloadInstall$/);
    expect(button).toBeEnabled();
    expect(button).not.toHaveClass("MuiButton-fullWidth");
    await user.click(button);
    expect(h.onInstall).toHaveBeenCalledWith(item);

    rerender(<CommunityActionButton item={item} handlers={h} fullWidth />);
    expect(screen.getByRole("button", { name: /Install$/ })).toHaveClass("MuiButton-fullWidth");
  });

  it("offers an update with an upgrade icon", () => {
    render(
      <CommunityActionButton
        item={communityItem({ installed_version: "1.0.0", update_available: true })}
        handlers={handlers()}
      />,
    );
    expect(screen.getByRole("button", { name: /Update to 1\.2\.0$/ })).toHaveTextContent(
      /^upgradeUpdate to 1\.2\.0$/,
    );
  });

  it("is disabled while another install runs or the page is busy", () => {
    const item = communityItem();
    const { rerender } = render(
      <CommunityActionButton item={item} handlers={handlers({ busyKey: "other-key" })} />,
    );
    expect(screen.getByRole("button", { name: /Install$/ })).toBeDisabled();
    rerender(<CommunityActionButton item={item} handlers={handlers({ isWorking: true })} />);
    expect(screen.getByRole("button", { name: /Install$/ })).toBeDisabled();
    rerender(<CommunityActionButton item={item} handlers={handlers()} />);
    expect(screen.getByRole("button", { name: /Install$/ })).toBeEnabled();
  });

  it("says which Turbo EA an incompatible entry needs", async () => {
    const user = userEvent.setup();
    render(
      <CommunityActionButton
        item={communityItem({ compatible: false, core_min: "9.1.0" })}
        handlers={handlers()}
      />,
    );
    const button = screen.getByRole("button", { name: "Needs a newer Turbo EA" });
    expect(button).toBeDisabled();
    await user.hover(button.parentElement as HTMLElement);
    expect(
      await screen.findByRole("tooltip", { name: "Needs Turbo EA 9.1.0 or later." }),
    ).toBeInTheDocument();
  });

  it("points a mismatch with a key trusted here to Trusted publishers", async () => {
    const user = userEvent.setup();
    const mismatch = (source: "app" | "server") => (
      <CommunityActionButton
        item={codeItem({ publisher_trust: "key_mismatch", publisher_trust_source: source })}
        handlers={handlers()}
      />
    );
    const { rerender } = render(mismatch("app"));
    const target = () =>
      screen.getByRole("button", { name: /Key does not match$/ }).parentElement as HTMLElement;
    await user.hover(target());
    expect(
      await screen.findByRole("tooltip", {
        name: /Check the new key with the publisher, then remove them under Trusted publishers on the Installed tab and trust the new key\.$/,
      }),
    ).toBeInTheDocument();
    await user.unhover(target());

    rerender(mismatch("server"));
    await user.hover(target());
    expect(
      await screen.findByRole("tooltip", { name: /Ask whoever operates this deployment/ }),
    ).toBeInTheDocument();
  });

  it("reads every label and hint from the viewer's language", async () => {
    const labels = {
      trust: translated("extensions.community.trustPublisher"),
      mismatch: translated("extensions.community.keyMismatchShort"),
      mismatchHint: translated("extensions.community.keyMismatch"),
      newer: translated("extensions.community.needsNewer"),
      newerHint: translated("extensions.community.incompatible", { version: "9.1.0" }),
      install: translated("extensions.store.install"),
      installing: translated("extensions.store.installing"),
      update: translated("extensions.store.update", { version: "1.2.0" }),
      updating: translated("extensions.store.updating"),
    };
    await inSpanish();
    const user = userEvent.setup();
    const h = handlers();
    const { rerender } = render(<CommunityActionButton item={codeItem()} handlers={h} />);
    expect(screen.getByRole("button", { name: new RegExp(`${labels.trust}$`) })).toBeEnabled();

    rerender(
      <CommunityActionButton
        item={codeItem({ publisher_trust: "key_mismatch" })}
        handlers={h}
      />,
    );
    const mismatch = screen.getByRole("button", {
      name: new RegExp(`${labels.mismatch}$`),
    });
    await user.hover(mismatch.parentElement as HTMLElement);
    expect(
      await screen.findByRole("tooltip", { name: labels.mismatchHint }),
    ).toBeInTheDocument();
    await user.unhover(mismatch.parentElement as HTMLElement);

    rerender(
      <CommunityActionButton
        item={communityItem({ compatible: false, core_min: "9.1.0" })}
        handlers={h}
      />,
    );
    const newer = screen.getByRole("button", { name: labels.newer });
    await user.hover(newer.parentElement as HTMLElement);
    expect(await screen.findByRole("tooltip", { name: labels.newerHint })).toBeInTheDocument();
    await user.unhover(newer.parentElement as HTMLElement);

    const item = communityItem();
    rerender(<CommunityActionButton item={item} handlers={h} />);
    expect(screen.getByRole("button")).toHaveTextContent(`download${labels.install}`);
    rerender(
      <CommunityActionButton item={item} handlers={handlers({ busyKey: item.key })} />,
    );
    expect(screen.getByRole("button")).toHaveTextContent(labels.installing);

    const update = communityItem({ installed_version: "1.0.0", update_available: true });
    rerender(<CommunityActionButton item={update} handlers={h} />);
    expect(screen.getByRole("button")).toHaveTextContent(`upgrade${labels.update}`);
    rerender(
      <CommunityActionButton item={update} handlers={handlers({ busyKey: update.key })} />,
    );
    expect(screen.getByRole("button")).toHaveTextContent(labels.updating);
  });
});

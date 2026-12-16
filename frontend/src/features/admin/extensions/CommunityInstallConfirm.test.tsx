import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";
import { codeItem, communityItem } from "@/test/fixtures/community";

import CommunityInstallConfirm from "./CommunityInstallConfirm";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

describe("CommunityInstallConfirm", () => {
  it("is closed without an item", () => {
    render(<CommunityInstallConfirm item={null} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("names a data pack and who shared it", () => {
    render(
      <CommunityInstallConfirm item={communityItem()} onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );
    const dialog = screen.getByRole("dialog", { name: "Install ISO 27001 controls?" });
    expect(dialog).toHaveTextContent(
      "ISO 27001 controls is shared by alice and was not built or reviewed by Turbo EA. It adds to your metamodel",
    );
  });

  it("names a full extension and who shared it", () => {
    render(
      <CommunityInstallConfirm
        item={codeItem({ publisher_trust: "trusted" })}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Install Bob's sync?" });
    expect(dialog).toHaveTextContent(
      "Bob's sync is shared by bob and was not built or reviewed by Turbo EA. It is a full extension",
    );
  });

  it("confirms the entry only once the risk is ticked, and cancels", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const item = communityItem();
    render(<CommunityInstallConfirm item={item} onCancel={onCancel} onConfirm={onConfirm} />);
    const dialog = screen.getByRole("dialog");
    const go = within(dialog).getByRole("button", { name: /Continue to preview$/ });
    expect(go).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox"));
    expect(go).toBeEnabled();
    await user.click(go);
    expect(onConfirm).toHaveBeenCalledWith(item);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("reads every label from the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const data = communityItem();
    const code = codeItem({ publisher_trust: "trusted" });
    const who = (item: typeof data) => ({ name: item.name, publisher: item.publisher });
    const labels: [string, Record<string, string>?][] = [
      ["extensions.community.confirmTitle", { name: data.name }],
      ["extensions.community.confirmData", who(data)],
      ["extensions.community.confirmFull", who(code)],
      ["extensions.community.confirmTick"],
      ["extensions.uninstall.cancel"],
      ["extensions.community.confirmInstall"],
    ];
    for (const [key, opts] of labels) expect(es(key, opts)).not.toBe(en(key, opts));

    await act(async () => {
      await i18n.changeLanguage("es");
    });
    const { rerender } = render(
      <CommunityInstallConfirm item={data} onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );
    let dialog = screen.getByRole("dialog", {
      name: es("extensions.community.confirmTitle", { name: data.name }),
    });
    expect(dialog).toHaveTextContent(es("extensions.community.confirmData", who(data)));
    expect(within(dialog).getByText(es("extensions.community.confirmTick"))).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: es("extensions.uninstall.cancel") }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", {
        name: new RegExp(`${escapeRe(es("extensions.community.confirmInstall"))}$`),
      }),
    ).toBeInTheDocument();

    rerender(<CommunityInstallConfirm item={code} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(es("extensions.community.confirmFull", who(code)));
  });
});

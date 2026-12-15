/**
 * The PPM Gantt (gantt-task-react): the demo initiative's timeline renders its
 * bars and both milestones, and the task list's Reference column links a work
 * package to its tracker without opening the work package.
 */
import { expect, gotoApp, test } from "./fixtures";
import { t } from "./i18n";

test("the initiative Gantt renders bars and milestones", async ({ page, demo }) => {
  await gotoApp(page, `/ppm/${demo.migrationId}?tab=gantt`);
  await expect(page.getByTestId("gantt-main")).toBeVisible();
  await expect.poll(() => page.locator('[data-testid^="task-bar-"]').count()).toBeGreaterThan(0);
  await expect(page.getByTestId("task-milestone-Go/No-Go Decision")).toBeVisible();
  await expect(page.getByTestId("task-milestone-Go-Live")).toBeVisible();
});

test("the Reference column links a work package to its tracker, and the click opens no dialog", async ({
  page,
  demo,
}) => {
  await gotoApp(page, `/ppm/${demo.migrationId}?tab=gantt`);
  await expect(page.getByTestId("gantt-main")).toBeVisible();
  await expect(page.getByRole("button", { name: t("ppm:ganttReference") })).toBeVisible();

  // The demo seed links "Integration & Testing" to a (fictional) Jira issue.
  const link = page.getByRole("link", { name: "ERP-142", exact: true });
  await expect(link).toHaveAttribute("href", "https://jira.nexatech.example/browse/ERP-142");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  // Follow nothing: cancel the link's navigation before it starts (a capture
  // listener on the document runs ahead of React's), so no tab opens and no
  // request leaves for the fictional host. React's handlers still run.
  await page.evaluate(() => {
    document.addEventListener(
      "click",
      (e) => {
        if ((e.target as Element).closest("[data-testid='external-ref-link']")) e.preventDefault();
      },
      true,
    );
  });
  await link.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("gantt-main")).toBeVisible();
});

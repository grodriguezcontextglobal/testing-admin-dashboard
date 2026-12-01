import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SubscriptionPlansPage from "./SubscriptionPlansPage";
import { devitrakApi } from "../../../api/devitrakApi";

vi.mock("../../../api/devitrakApi", () => ({
  devitrakApi: { post: vi.fn(), get: vi.fn() },
}));

const store = configureStore({
  reducer: {
    admin: () => ({
      user: { companyData: { id: "company-1", company_name: "Acme Events" } },
    }),
  },
});

const renderPage = (entry = "/profile/subscription") =>
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[entry]}>
          <SubscriptionPlansPage />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>,
  );

const card = (name) => screen.getByRole("region", { name: `${name} plan` });

describe("SubscriptionPlansPage", () => {
  const assign = vi.fn();

  beforeEach(() => {
    devitrakApi.get.mockReset();
    devitrakApi.post.mockReset();
    assign.mockReset();
    vi.stubGlobal("location", { ...window.location, assign });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the three plans with their caps", async () => {
    devitrakApi.get.mockResolvedValue({ data: { plan: "free" } });
    renderPage();
    expect(within(card("Free")).getByText("Up to 3 staff members")).toBeTruthy();
    expect(within(card("Free")).getByText("Up to 1,000 inventory items")).toBeTruthy();
    expect(within(card("Pro")).getByText("Up to 10 staff members")).toBeTruthy();
    expect(within(card("Pro")).getByText("Up to 4,000 inventory items")).toBeTruthy();
    expect(within(card("Enterprise")).getByText("Custom")).toBeTruthy();
  });

  it("marks Free as current and says so when the plan cannot be loaded", async () => {
    devitrakApi.get.mockRejectedValue(new Error("404"));
    renderPage();
    expect(await screen.findByText(/couldn.t load your current plan/i)).toBeTruthy();
    expect(within(card("Free")).getAllByText("Current plan").length).toBeGreaterThan(0);
  });

  it("marks the plan the server reports as current", async () => {
    devitrakApi.get.mockResolvedValue({ data: { plan: "pro" } });
    renderPage();
    await waitFor(() => expect(within(card("Pro")).getAllByText("Current plan").length).toBeGreaterThan(0));
    expect(within(card("Pro")).queryByText("Upgrade to Pro")).toBeNull();
  });

  it("switches Pro to the annual price", async () => {
    devitrakApi.get.mockResolvedValue({ data: {} });
    renderPage();
    expect(within(card("Pro")).getByText("$320")).toBeTruthy();
    fireEvent.click(screen.getByText("Annual"));
    expect(within(card("Pro")).getByText("$3,000")).toBeTruthy();
    expect(within(card("Pro")).getByText(/save \$840 a year/)).toBeTruthy();
  });

  it("starts a checkout for the chosen interval and follows a Stripe Checkout URL", async () => {
    devitrakApi.get.mockResolvedValue({ data: {} });
    devitrakApi.post.mockResolvedValue({ data: { url: "https://checkout.stripe.com/c/pay/cs_test_1" } });
    renderPage();
    fireEvent.click(screen.getByText("Annual"));
    fireEvent.click(screen.getByText("Upgrade to Pro"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cs_test_1"));
    expect(devitrakApi.post).toHaveBeenCalledWith("/company/subscription/checkout", {
      plan: "pro",
      interval: "year",
    });
  });

  it("does not follow a checkout URL that is not Stripe's", async () => {
    devitrakApi.get.mockResolvedValue({ data: {} });
    devitrakApi.post.mockResolvedValue({ data: { url: "https://evil.example/pay" } });
    renderPage();
    fireEvent.click(screen.getByText("Upgrade to Pro"));
    await waitFor(() => expect(devitrakApi.post).toHaveBeenCalled());
    expect(await screen.findByText("We couldn't open the payment page.")).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  it("explains the limit the notice sent the person here for", async () => {
    devitrakApi.get.mockResolvedValue({ data: { plan: "free", limits: { staff: 3, items: 1000 } } });
    renderPage("/profile/subscription?limit=staff");
    expect(
      await screen.findByText(
        "You've reached the 3 staff members included in your Free plan. Upgrade to add more.",
      ),
    ).toBeTruthy();
    expect(within(card("Pro")).getByText("Upgrade to Pro")).toBeTruthy();
  });

  it("shows the same message from the usage the server reports", async () => {
    devitrakApi.get.mockResolvedValue({
      data: { plan: "free", limits: { staff: 3, items: 1000 }, usage: { staff: 1, items: 1000 } },
    });
    renderPage();
    expect(
      await screen.findByText(
        "You've reached the 1,000 inventory items included in your Free plan. Upgrade to add more.",
      ),
    ).toBeTruthy();
  });

  it("shows no limit message while there is room", async () => {
    devitrakApi.get.mockResolvedValue({
      data: { plan: "free", limits: { staff: 3, items: 1000 }, usage: { staff: 1, items: 10 } },
    });
    renderPage();
    await waitFor(() => expect(devitrakApi.get).toHaveBeenCalled());
    expect(screen.queryByText(/You've reached/)).toBeNull();
  });

  it("sends Enterprise to sales by email", async () => {
    devitrakApi.get.mockResolvedValue({ data: {} });
    renderPage();
    const link = within(card("Enterprise")).getByText("Contact sales").closest("a");
    expect(link.getAttribute("href")).toMatch(/^mailto:support@devitrak\.net\?subject=Devitrak%20Enterprise%20plan%3A%20Acme%20Events/);
  });

  /**
   * Managing a subscription that already exists.
   *
   * The server built `POST /company/subscription/portal` on 2026-11-06 and the
   * client called it nowhere, so everything after the first payment -- update a
   * card, read an invoice, cancel -- had no way in from the dashboard.
   *
   * The portal answers a URL on `billing.stripe.com`, which is a different host
   * from Checkout's, and 409 when the company has no Stripe customer: nobody has
   * paid, so there is nothing to manage. That is a sentence, not an error.
   */
  describe("managing billing", () => {
    it("opens the portal and follows a Stripe billing URL", async () => {
      devitrakApi.get.mockResolvedValue({ data: {} });
      devitrakApi.post.mockResolvedValue({
        data: { ok: true, url: "https://billing.stripe.com/p/session/abc" },
      });
      renderPage();

      fireEvent.click(await screen.findByText("Manage billing"));

      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith("https://billing.stripe.com/p/session/abc"),
      );
      expect(devitrakApi.post).toHaveBeenCalledWith("/company/subscription/portal", {});
    });

    it("does not follow a URL that is not the Stripe portal", async () => {
      devitrakApi.get.mockResolvedValue({ data: {} });
      // Checkout's host is not the portal's, and neither is anything else.
      devitrakApi.post.mockResolvedValue({
        data: { ok: true, url: "https://checkout.stripe.com/c/pay/cs_1" },
      });
      renderPage();

      fireEvent.click(await screen.findByText("Manage billing"));

      await waitFor(() => expect(devitrakApi.post).toHaveBeenCalled());
      expect(assign).not.toHaveBeenCalled();
    });

    it("says there is nothing to manage on a 409, rather than reporting a failure", async () => {
      devitrakApi.get.mockResolvedValue({ data: {} });
      devitrakApi.post.mockRejectedValue({ response: { status: 409, data: {} } });
      renderPage();

      fireEvent.click(await screen.findByText("Manage billing"));

      expect(await screen.findByText(/nothing to manage yet/i)).toBeTruthy();
      expect(assign).not.toHaveBeenCalled();
    });
  });
});

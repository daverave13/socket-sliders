import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import Catalog from "~/routes/catalog";
import { railItems, sliderItems, measurementSystemOf } from "~/lib/catalog-data";

// Cards mount WebGL canvases; render just the name for these tests
vi.mock("~/components/CatalogCard", () => ({
  CatalogCard: ({ item }: { item: { name: string } }) => (
    <div data-testid="catalog-card">{item.name}</div>
  ),
  CatalogPreviewCanvas: () => null,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderCatalog(initialEntry = "/catalog") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/catalog"
          element={
            <>
              <Catalog {...({} as any)} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const viewRadio = (name: RegExp) =>
  within(screen.getByRole("radiogroup", { name: /catalog/i })).getByRole("radio", { name });
const cardCount = () => screen.queryAllByTestId("catalog-card").length;
const metricCount = sliderItems.filter((i) => measurementSystemOf(i) === "metric").length;

describe("Catalog route", () => {
  it("shows only sliders by default", () => {
    renderCatalog();
    expect(viewRadio(/sliders/i)).toBeChecked();
    expect(cardCount()).toBe(sliderItems.length);
  });

  it("switches to the rails view and records it in the URL", async () => {
    renderCatalog();
    await userEvent.click(viewRadio(/rails/i));
    expect(cardCount()).toBe(railItems.length);
    expect(screen.queryByRole("radiogroup", { name: /measurement system/i })).toBeNull();
    expect(screen.getByTestId("location")).toHaveTextContent("view=rails");
  });

  it("shows the slider fit disclaimer once, only on the sliders view", async () => {
    renderCatalog();
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(/brands vary/i);
    expect(within(note).getByRole("link", { name: /generator/i })).toHaveAttribute(
      "href",
      "/generators"
    );
    expect(sliderItems.some((i) => /generator/i.test(i.description))).toBe(false);

    // The rails view swaps it for a note on which sliders fit which rails
    await userEvent.click(viewRadio(/rails/i));
    const railNote = screen.getByRole("note");
    expect(railNote).not.toHaveTextContent(/brands vary/i);
    expect(railNote).toHaveTextContent(/double \(2x\) rails hold horizontal sliders/i);
    expect(within(railNote).getByRole("link", { name: /generator/i })).toHaveAttribute(
      "href",
      "/generators?orientation=horizontal"
    );
  });

  it("filters sliders by measurement system", async () => {
    renderCatalog();
    const group = screen.getByRole("radiogroup", { name: /measurement system/i });
    await userEvent.click(within(group).getByRole("radio", { name: /metric/i }));
    expect(cardCount()).toBe(metricCount);
    expect(screen.getByTestId("location")).toHaveTextContent("system=metric");

    await userEvent.click(within(group).getByRole("radio", { name: /imperial/i }));
    expect(cardCount()).toBe(sliderItems.length - metricCount);
  });

  it("selects an option when its row text is clicked, not just the radio", async () => {
    renderCatalog();
    const group = screen.getByRole("radiogroup", { name: /measurement system/i });
    await userEvent.click(within(group).getByText(String(metricCount)));
    expect(within(group).getByRole("radio", { name: /metric/i })).toBeChecked();
    expect(cardCount()).toBe(metricCount);
  });

  it("restores the system filter from the URL", () => {
    renderCatalog("/catalog?system=metric");
    expect(cardCount()).toBe(metricCount);
  });

  it("sorts sliders by size and records it in the URL", async () => {
    renderCatalog();
    const sortGroup = screen.getByRole("radiogroup", { name: /sort by/i });
    await userEvent.click(within(sortGroup).getByRole("radio", { name: /large to small/i }));
    expect(screen.getByTestId("location")).toHaveTextContent("sort=size-desc");
    // Sizes interleave across systems: 13/16" = 20.6mm, 3/4" = 19.05mm
    const names = screen.getAllByTestId("catalog-card").map((el) => el.textContent);
    expect(names.slice(0, 4)).toEqual([
      "Vertical Slider 21mm",
      'Vertical Slider 13/16"',
      'Vertical Slider 3/4"',
      "Vertical Slider 19mm",
    ]);
  });

  it("filters rails by width and records it in the URL", async () => {
    renderCatalog("/catalog?view=rails");
    const widthGroup = screen.getByRole("radiogroup", { name: /rail width/i });
    await userEvent.click(within(widthGroup).getByRole("radio", { name: /double/i }));
    expect(screen.getByTestId("location")).toHaveTextContent("width=double");
    const names = screen.getAllByTestId("catalog-card").map((el) => el.textContent);
    expect(names).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Gridfinity Rail 2x${n}`));

    await userEvent.click(within(widthGroup).getByRole("radio", { name: /all/i }));
    expect(screen.getByTestId("location")).not.toHaveTextContent("width=");
    expect(cardCount()).toBe(railItems.length);
  });

  it("resets sort when switching views", async () => {
    renderCatalog("/catalog?sort=size-desc");
    await userEvent.click(viewRadio(/rails/i));
    expect(screen.getByTestId("location")).not.toHaveTextContent("sort=");
    const sortGroup = screen.getByRole("radiogroup", { name: /sort by/i });
    expect(within(sortGroup).getByRole("radio", { name: /short to long/i })).toBeChecked();
  });

  it("collapses the filter panel behind a toggle on mobile", async () => {
    renderCatalog("/catalog?system=metric");
    const toggle = screen.getByRole("button", { name: /filters & sort/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("Sliders · Metric");
    expect(document.getElementById("catalog-filters")).toHaveClass("hidden", "lg:block");

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("catalog-filters")).not.toHaveClass("hidden");

    // Stays open across a view switch
    await userEvent.click(viewRadio(/rails/i));
    expect(screen.getByRole("button", { name: /filters & sort/i })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });
});

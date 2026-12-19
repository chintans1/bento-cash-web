import { expect, it } from "vitest";
import { sidebarPosition } from "../sticky-sidebar";

it("follows page movement between sticky edges without jumping on reversal", () => {
  let offset = 0;
  function scrollTo(top: number) {
    const next = sidebarPosition({ top, height: 3000 }, 1000, 800, 16, offset);
    offset = next.offset;
    return next.top;
  }
  expect(scrollTo(72)).toBe(16);
  expect(scrollTo(-80)).toBe(-80);
  expect(scrollTo(-500)).toBe(-216);
  expect(scrollTo(-600)).toBe(-216);
  expect(scrollTo(-550)).toBe(-166);
  expect(scrollTo(-300)).toBe(16);
  expect(scrollTo(-310)).toBe(6);
});

it("limits travel to the available grid height", () => {
  expect(
    sidebarPosition({ top: -500, height: 1100 }, 1000, 800, 16, 0).offset
  ).toBe(100);
});

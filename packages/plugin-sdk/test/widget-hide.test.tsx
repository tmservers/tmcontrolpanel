/** @jsxRuntime automatic */
/** @jsxImportSource maniatsx */
import { render } from "maniatsx";
import { describe, expect, it } from "vitest";
import { WidgetFrame } from "../src/ui";

const page = (hideDirection?: "side" | "up") =>
  render(
    <WidgetFrame
      id="w"
      position={{ x: -57, y: 88 }}
      hideWhileDriving
      hideDirection={hideDirection}
    />,
  );

describe("WidgetFrame hide while driving", () => {
  it("slides to the side by default", () => {
    const xml = page();
    expect(xml).toContain("x = 322.0;");
    expect(xml).not.toContain("widgetBasePosition[1] + 180.0");
    expect(xml).toContain("hidescript();");
  });

  it("slides off the top with hideDirection up", () => {
    const xml = page("up");
    expect(xml).toContain("declare Real y = widgetBasePosition[1] + 180.0;");
    expect(xml).toContain(
      `"<frame pos='" ^ widgetBasePosition[0] ^ " " ^ y ^ "' />"`,
    );
    expect(xml).not.toContain("x = 322.0;");
  });
});

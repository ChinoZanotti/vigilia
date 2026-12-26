import { beforeEach, expect, it } from "vitest";
import { forgetCampaigns, knownCampaigns, rememberCampaigns } from "./known.ts";

beforeEach(forgetCampaigns);

it("recuerda las borradas desde otro dispositivo", () => {
  rememberCampaigns(["a", "b"]);
  rememberCampaigns(["b", "c"]);
  expect(knownCampaigns()).toEqual(["a", "b", "c"]);
});

it("si no hay ninguna en común es otra cuenta y empieza de nuevo", () => {
  rememberCampaigns(["a", "b"]);
  rememberCampaigns(["x"]);
  expect(knownCampaigns()).toEqual(["x"]);
});

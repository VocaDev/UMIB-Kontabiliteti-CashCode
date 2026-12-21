import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { isPublicPath } from "../modules/tenancy/home";
import sitemap from "./sitemap";

it("lists every public page of the website, and only pages a visitor can open", () => {
  const paths = sitemap().map(({ url }) => new URL(url).pathname);
  const site = join(__dirname, "(site)");
  const pages = readdirSync(site).filter((name) => existsSync(join(site, name, "page.tsx")) && !["404", "maintenance"].includes(name));
  expect(paths).toEqual(expect.arrayContaining(["/", ...pages.map((name) => `/${name}`)]));
  expect(paths.filter((path) => !isPublicPath(path))).toEqual([]);
});

it("shows no placeholder on the website", () => {
  for (const file of ["site.sq", "site.en", "help.sq", "help.en"]) {
    expect(readFileSync(join(__dirname, `../messages/${file}.json`), "utf8")).not.toMatch(/\[(?:email|\.\.\.)\]|TODO|lorem/i);
  }
});

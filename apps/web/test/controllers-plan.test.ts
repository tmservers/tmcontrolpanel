import {
  planController,
  type StackFacts,
  type StackTemplates,
} from "@/lib/controllers/plan";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../hetzner/", import.meta.url);
const templates: StackTemplates = {
  controllers: Object.fromEntries(
    ["evosc", "maniacontrol", "minicontrol", "pyplanet"].map((type) => [
      type,
      readFileSync(new URL(`${type}/docker-compose.yml`, root), "utf8"),
    ]),
  ) as StackTemplates["controllers"],
  mysql: readFileSync(
    new URL("docker-configs/docker-compose.mysql.yml", root),
    "utf8",
  ),
};
const fresh = {
  user: "fresh",
  password: "fresh-pass",
  root_password: "fresh-root",
};
const facts = (overrides: Partial<StackFacts> = {}): StackFacts => ({
  dir: "/stacks/stack-1",
  files: ["/hetzner/docker-compose.yml"],
  env: {},
  services: [{ service: "dedicated", container: "stack-1-dedicated-1" }],
  ...overrides,
});

describe("planController", () => {
  it("adds MySQL with fresh credentials and the game's userdata volume", () => {
    const plan = planController(
      facts(),
      { type: "pyplanet", env: { PY_ADMINS: "admin" } },
      templates,
      fresh,
    );
    expect(plan.files).toContain("/stacks/stack-1/controller.yml");
    expect(plan.overlay).toContain("userdata:");
    expect(plan.overlay).toContain("mysql:");
    expect(plan.database).toMatchObject({
      name: "controller",
      user: "fresh",
      rootPassword: "fresh-root",
    });
  });
  it("switches controllers with a separate database and retains credentials", () => {
    const base = facts({
      files: [
        "/hetzner/pyplanet/docker-compose.yml",
        "/hetzner/docker-configs/docker-compose.mysql.yml",
      ],
      env: {
        DB_HOST: "mysql",
        DB_ROOT_PASSWORD: "root",
        DB_USER: "user",
        DB_PASSWORD: "pass",
        DB_NAME: "controller",
        DB_NAME_PYPLANET: "controller",
      },
      services: [
        { service: "pyplanet", container: "old" },
        { service: "mysql", container: "db" },
      ],
    });
    const next = planController(
      base,
      { type: "minicontrol", env: {} },
      templates,
      fresh,
    );
    expect(next.remove).toEqual(["old"]);
    expect(next.overlay).toContain('profiles: ["disabled"]');
    expect(next.database).toMatchObject({
      name: "controller_minicontrol",
      user: "user",
      rootPassword: "root",
    });
    const back = planController(
      {
        ...base,
        env: {
          ...base.env,
          DB_NAME_PYPLANET: "controller",
          DB_NAME_MINICONTROL: "controller_minicontrol",
        },
      },
      { type: "pyplanet", env: {} },
      templates,
      fresh,
    );
    expect(back.database?.name).toBe("controller");
  });
  it("removes a controller and leaves a remote database alone", () => {
    expect(planController(facts(), null, templates, fresh).overlay).toBeNull();
    const remote = planController(
      facts({
        files: ["/hetzner/pyplanet/docker-compose.yml"],
        env: {
          DB_HOST: "db.example",
          DB_NAME: "remote",
          DB_USER: "u",
          DB_PASSWORD: "p",
        },
      }),
      { type: "pyplanet", env: {} },
      templates,
      fresh,
    );
    expect(remote.database).toBeNull();
  });
});

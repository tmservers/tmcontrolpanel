import { HandlebarsServer } from "@/lib/handlebars";
import { readFileSync } from "fs";
import path from "path";
import { packageDirectorySync } from "pkg-dir";
import "server-only";

// Launch and stack scripts shared by every provider; the folder keeps its historic name
const dir = path.join(packageDirectorySync() || process.cwd(), "hetzner");
const compile = (file: string) =>
  HandlebarsServer.compile(readFileSync(path.join(dir, file), "utf-8"));

export const dediTemplate = compile("server-init.sh.hbs");
export const dbTemplate = compile("database-init.sh.hbs");
export const tmServerTemplate = compile("add-server.sh.hbs");

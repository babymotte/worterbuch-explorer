import fs from "node:fs";
import path from "node:path";

const MODULE_ID = "virtual:dependency-licenses";
const RESOLVED_ID = `\0${MODULE_ID}`;

/**
 * Provides the name, version and license of every runtime dependency, including
 * transitive ones, as a module. The list comes from package-lock.json, the
 * details from the installed packages.
 */
export default function dependencyLicenses() {
  let root;
  return {
    name: "dependency-licenses",
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === MODULE_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) {
        return undefined;
      }
      this.addWatchFile(path.join(root, "package-lock.json"));
      return `export default ${JSON.stringify(collectLicenses(root))};`;
    },
  };
}

export function collectLicenses(root) {
  const lockFile = path.join(root, "package-lock.json");
  const { packages } = JSON.parse(fs.readFileSync(lockFile, "utf8"));
  const found = new Map();

  for (const [location, entry] of Object.entries(packages)) {
    if (!location || entry.dev || entry.devOptional) {
      continue;
    }
    const dir = path.join(root, location);
    const manifest = path.join(dir, "package.json");
    if (entry.optional && !fs.existsSync(manifest)) {
      // not installed on this platform, so it cannot be part of the bundle
      continue;
    }
    const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
    // the same version can be installed in several places
    found.set(`${pkg.name}@${pkg.version}`, {
      name: pkg.name,
      version: pkg.version,
      license: licenseName(pkg),
      text: licenseText(dir),
    });
  }

  return [...found.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name, "en") ||
      a.version.localeCompare(b.version, "en", { numeric: true }),
  );
}

function licenseName({ license, licenses }) {
  // old packages use objects or a list instead of an SPDX expression
  const names = [license ?? licenses ?? []]
    .flat()
    .map((l) => (typeof l === "string" ? l : l.type))
    .filter(Boolean);
  return names.join(" OR ") || "unknown";
}

function licenseText(dir) {
  const files = fs.readdirSync(dir).sort();
  const read = (file) => fs.readFileSync(path.join(dir, file), "utf8").trim();

  const texts = files
    .filter((f) => /^(licen[cs]e|copying|notice)([.-]|$)/i.test(f))
    .map(read);
  if (texts.length > 0) {
    return texts.join("\n\n");
  }

  // some packages only have a license section at the end of their readme
  const readme = files.find((f) => /^readme(\.|$)/i.test(f));
  const section = readme && read(readme).match(/^(#+ *)?licen[cs]e\s*$[^]*/im);
  return section ? section[0] : null;
}

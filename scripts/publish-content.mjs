import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir, appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { syncContent, extractProjectLabels, validateSchema } from "./sync-notion.mjs";
import { createNotionApi } from "./notion-api.mjs";

export const contentPath = post => `${post.kind === "reading" ? "/bookshelf" : "/notes"}/${post.slug}`;
export function shouldPublish(snapshot, live, revision) {
  return snapshot.version !== live?.version || revision !== live?.revision;
}
function command(name, args, env) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(name, args, { env, stdio: ["ignore", "pipe", "inherit"], shell: false });
    let output = "";
    child.stdout.on("data", data => { output += data; });
    child.on("error", () => reject(new Error(`${name} could not start`)));
    child.on("exit", code => code === 0 ? resolveResult(output.trim()) : reject(new Error(`${name} failed (${code}); inspect workflow logs`)));
  });
}

export async function verifyDeployment(base, snapshot, previousPaths = [], { fetcher = fetch, revision, bypass } = {}) {
  const headers = bypass ? { "x-vercel-protection-bypass": bypass } : {};
  const get = path => fetcher(new URL(path, base), { headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30_000) });
  const response = await get(`/api/content-version?check=${Date.now()}`);
  if (!response.ok) throw new Error(`Version endpoint HTTP ${response.status}`);
  const manifest = await response.json();
  if (manifest.version !== snapshot.version || revision && manifest.revision !== revision) throw new Error("Deployed version does not match this build");
  const paths = snapshot.posts.map(contentPath);
  if (JSON.stringify([...manifest.paths].sort()) !== JSON.stringify([...paths].sort())) throw new Error("Deployed article manifest differs");
  for (const path of paths) {
    const result = await get(path);
    if (result.status !== 200) throw new Error(`Article ${path}: HTTP ${result.status}`);
    await result.body?.cancel();
  }
  const removed = previousPaths.filter(path => !paths.includes(path));
  for (const path of removed) {
    if (!/^\/(notes|bookshelf)\/[a-z0-9-]+$/.test(path)) continue;
    const result = await get(path);
    if (result.status !== 404) throw new Error(`Withdrawn article ${path} is still reachable`);
    await result.body?.cancel();
  }
  for (const path of ["/rss.xml", "/sitemap.xml"]) {
    const result = await get(path);
    if (!result.ok) throw new Error(`${path}: HTTP ${result.status}`);
    const body = await result.text();
    for (const article of paths) if (!body.includes(`${article}<`)) throw new Error(`${path} is missing ${article}`);
    for (const article of removed) if (body.includes(`${article}<`)) throw new Error(`${path} still includes ${article}`);
  }
  return manifest;
}

export async function publish({ sync, live, revision, build, deploy, verify, promote, report }) {
  let stage = "syncing";
  const update = async (state, details = {}) => { stage = state; await report({ state, ...details }); };
  try {
    await update("syncing");
    const snapshot = await sync();
    if (!shouldPublish(snapshot, live, revision)) { await update("unchanged", { version: snapshot.version }); return; }
    const details = { version: snapshot.version, revision, count: snapshot.posts.length, paths: snapshot.posts.map(contentPath) };
    await update("building", details); await build();
    await update("deploying", details); const url = await deploy();
    await update("verifying-staged", { ...details, deployment: url }); await verify(url, snapshot);
    await update("promoting", details); await promote(url);
    await update("verifying-production", details); await verify(null, snapshot);
    await update("published", { ...details, deployment: url });
  } catch (error) {
    await report({ state: "failed", failedStage: stage, error: error.message }); throw error;
  }
}

async function main() {
  const env = { ...process.env };
  await mkdir(".publishing", { recursive: true });
  let state = { startedAt: new Date().toISOString(), runId: env.GITHUB_RUN_ID || "local" };
  const report = async details => {
    state = { ...state, ...details, updatedAt: new Date().toISOString() };
    await writeFile(".publishing/report.json", JSON.stringify(state, null, 2));
    console.log(`Publishing: ${details.state}`);
  };
  try {
    await report({ state: "checking-configuration" });
    for (const key of ["NOTION_TOKEN", "NOTION_DATA_SOURCE_ID", "NEXT_PUBLIC_SITE_URL", "VERCEL_TOKEN", "VERCEL_ORG_ID", "VERCEL_PROJECT_ID"]) if (!env[key]) throw new Error(`Missing ${key}`);
    if (!/^[a-f\d-]{32,36}$/i.test(env.NOTION_DATA_SOURCE_ID)) throw new Error("Invalid data source ID");
    const base = new URL(env.NEXT_PUBLIC_SITE_URL);
    if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/") throw new Error("Production URL must be an HTTPS origin");
    env.PUBLISH_REVISION = await command("git", ["rev-parse", "HEAD"], env);
    const headers = env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": env.VERCEL_AUTOMATION_BYPASS_SECRET } : {};
    const response = await fetch(new URL(`/api/content-version?check=${Date.now()}`, base), { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(30_000) });
    let live;
    if (response.ok) live = await response.json();
    else if (response.status !== 404) throw new Error(`Cannot read production version: HTTP ${response.status}`);
    if (!live?.enabled && env.NOTION_ACTIVATE !== "true") throw new Error("Review migration then set NOTION_ACTIVATE=true for first publication");
    const api = createNotionApi(env.NOTION_TOKEN);
    const schema = await api(`/data_sources/${env.NOTION_DATA_SOURCE_ID}`);
    validateSchema(schema);
    const labels = extractProjectLabels(await readFile("lib/projects.ts", "utf8"));
    const vercel = args => command("vercel", [...args, "--token", env.VERCEL_TOKEN], env);
    await publish({
      live, revision: env.PUBLISH_REVISION, report,
      sync: () => syncContent({ api, sourceId: env.NOTION_DATA_SOURCE_ID, projectLabels: labels, output: resolve("lib/content/notion-snapshot.json"), previous: live }),
      build: async () => {
        await vercel(["pull", "--yes", "--environment=production"]);
        // Override remote build settings so this exact validated snapshot is built once.
        const path = ".vercel/project.json";
        const project = JSON.parse(await readFile(path, "utf8"));
        project.settings = { ...project.settings, buildCommand: "npm run build" };
        await writeFile(path, JSON.stringify(project));
        await vercel(["build", "--prod"]);
      },
      deploy: async () => {
        const output = await vercel(["deploy", "--prebuilt", "--prod", "--skip-domain", "--yes"]);
        const url = output.split(/\s+/).findLast(s => /^https:\/\/[a-z\d-]+\.vercel\.app$/i.test(s));
        if (!url) throw new Error("Deployment CLI did not return a deployment URL");
        return url;
      },
      verify: (url, snapshot) => verifyDeployment(url || base, snapshot, live?.paths || [], { revision: env.PUBLISH_REVISION, bypass: env.VERCEL_AUTOMATION_BYPASS_SECRET }),
      promote: url => vercel(["promote", url, "--yes"]),
    });
  } catch (error) {
    if (state.state !== "failed") await report({ state: "failed", failedStage: state.state, error: error.message });
    process.exitCode = 1;
  } finally {
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `## Content publication\n\nState: **${state.state}**\n\nVersion: ${state.version || "unavailable"}\n\n${state.failedStage ? `Failed stage: ${state.failedStage}. See publishing-result artifact.\n` : ""}`);
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

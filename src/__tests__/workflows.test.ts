import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 規則寫在 .claude/rules/deploy.md 的 GitHub 與 Vercel 的設定
// 合併到 main 就會拿 secret 跑 workflow 所以 action 的版本與安裝方式要寫死
const WORKFLOWS = join(import.meta.dirname, "../../.github/workflows");
const files = readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name));
const read = (name: string) => readFileSync(join(WORKFLOWS, name), "utf8");

/** run: | 底下縮排比它深的那幾行 去掉共同的縮排 */
function runScript(name: string, stepName: string): string {
  const lines = read(name).split("\n");
  const step = lines.findIndex((line) => line.includes(`name: ${stepName}`));
  const start = lines.findIndex((line, i) => i > step && /^\s*run: \|\s*$/.test(line));
  const indent = (line: string) => line.length - line.trimStart().length;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && indent(line) <= indent(lines[start])) break;
    body.push(line);
  }
  const shared = Math.min(...body.filter((line) => line.trim()).map(indent));
  return body.map((line) => line.slice(shared)).join("\n");
}

describe("GitHub Actions 的 workflow", () => {
  it("每個 action 都釘在完整的 commit SHA，後面註解原本的版本：標籤可以被改指到別的程式碼，SHA 不行", () => {
    const uses = files.flatMap((name) =>
      read(name)
        .split("\n")
        .flatMap((line, i) => {
          const match = /^\s*(?:-\s+)?uses:\s*(\S+)(?:\s+#\s*(\S+))?\s*$/.exec(line);
          return match ? [{ at: `${name}:${i + 1}`, ref: match[1], tag: match[2] }] : [];
        }),
    );

    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((use) => !/^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/.test(use.ref)).map((use) => `${use.at} ${use.ref}`)).toEqual([]);
    expect(uses.filter((use) => !/^v\d/.test(use.tag ?? "")).map((use) => `${use.at} 少了版本註解`)).toEqual([]);
  });

  it("不用 pull_request_target：PR 的工作拿不到 secret", () => {
    expect(files.filter((name) => /\bpull_request_target\b/.test(read(name)))).toEqual([]);
  });

  it("db-migrate 安裝套件不跑安裝腳本：這個工作拿得到正式資料庫的連線字串，drizzle-kit 不需要安裝腳本也能跑", () => {
    const installs = read("db-migrate.yml")
      .split("\n")
      .filter((line) => /\bnpm (?:ci|install|i)\b/.test(line));

    expect(installs.length).toBeGreaterThan(0);
    expect(installs.filter((line) => !line.includes("--ignore-scripts"))).toEqual([]);
  });

  // CI 的 test (2) 連續三次遇到 Node 24 的 V8 當掉 exit 133 都是 threads 的 worker 同時跑 PGlite 的 WebAssembly
  it("CI 的測試用 forks：threads 的多個 worker 同時跑 PGlite（WebAssembly）時 Node 24 的 V8 偶爾當掉", () => {
    const runs = read("ci.yml")
      .split("\n")
      .filter((line) => /\bvitest run\b/.test(line));

    expect(runs.length).toBeGreaterThan(0);
    expect(runs.filter((line) => !/--pool[= ]forks\b/.test(line))).toEqual([]);
  });

  it("手動排程的 workflow 不給 GITHUB_TOKEN 任何權限", () => {
    expect(read("cron.yml")).toMatch(/^permissions: \{\}$/m);
  });
});

describe("手動排程的 workflow 只印狀態碼", () => {
  const SUMMARY = "排程摘要-不能出現在公開的-log";

  // GitHub 執行 run 的方式是 bash -eo pipefail 這裡照樣跑 連到本機的假網站
  // 只給這幾個環境變數 本機設了 http_proxy 也不會影響
  function runCronStep(port: number): Promise<{ status: number | null; output: string }> {
    const env = { NODE_ENV: "test" as const, PATH: process.env.PATH, HUB_URL: `http://127.0.0.1:${port}`, CRON_SECRET: "test-cron-secret", TASK: "audit:cleanup" };
    return new Promise((resolve) => {
      const child = spawn("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", runScript("cron.yml", "呼叫 /api/cron")], { env, stdio: ["ignore", "pipe", "pipe"] });
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => (output += chunk));
      child.stderr.on("data", (chunk: Buffer) => (output += chunk));
      child.on("close", (status: number | null) => resolve({ status, output }));
    });
  }

  async function callCron(status: number) {
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url} ${request.headers.authorization}`);
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify({ summary: SUMMARY }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    try {
      return { ...(await runCronStep(port)), requests };
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  it("成功時印出 HTTP 狀態碼，不印回應內容，帶著 CRON_SECRET 呼叫指定的排程", async () => {
    const result = await callCron(200);

    expect(result.status).toBe(0);
    expect(result.output).toContain("200");
    expect(result.output).not.toContain(SUMMARY);
    expect(result.requests).toEqual(["GET /api/cron/audit:cleanup Bearer test-cron-secret"]);
  });

  it("排程失敗（HTTP 500）時 job 照樣失敗，一樣不印回應內容", async () => {
    const result = await callCron(500);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("500");
    expect(result.output).not.toContain(SUMMARY);
  });

  it("連不上網站時 job 也失敗", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    await new Promise((resolve) => server.close(resolve));

    const result = await runCronStep(port);

    expect(result.status).not.toBe(0);
  });
});

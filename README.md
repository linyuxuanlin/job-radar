# Job Radar / 岗位雷达

[Open Job Radar](https://job-radar.wiki-power.com/) · [中文](https://job-radar.wiki-power.com/zh/) · [Guide](https://job-radar.wiki-power.com/guide/) · [Sources](https://job-radar.wiki-power.com/methodology/) · [Privacy](https://job-radar.wiki-power.com/privacy/)

A source-first employer-board workbench for applicants. Default editable title priorities emphasize semiconductor test, ATE, silicon validation, SLT, hardware and test automation; any role or location is searchable. The initial factual snapshot uses eight public Greenhouse, Lever and Ashby employer boards and excludes prospect/unlisted roles. Scope is limited; timestamps are source check times and do not guarantee a job remains available. Refresh compares IDs and recorded fields, retains stale records if a source fails, and does not treat timestamp churn as new jobs. No automated applications or evaluation of applicant qualifications.

## Install the offline archive (v1.0.1)

With Node.js 22+ and npm, put `job-radar-public-1.0.1.tgz` and its trusted `.sha256` file in a new private directory. Run the following there. If verification fails, stop. On Linux you can use `sha256sum -c` in place of `shasum -a 256 -c`.

```sh
shasum -a 256 -c job-radar-public-1.0.1.tgz.sha256 &&
  npm install --offline --prefix . --ignore-scripts --no-audit --no-fund --no-save --package-lock=false ./job-radar-public-1.0.1.tgz
```

The package is private, with zero runtime dependencies and no install hooks or registry publication. Use the installed executables directly from any working directory. On macOS or Linux, set the path while still in the install directory.

```sh
BIN="$PWD/node_modules/.bin"
"$BIN/job-radar" --version
"$BIN/job-radar" boards
"$BIN/job-radar" search --q ATE --limit 10
"$BIN/job-radar" brief --slug "SLUG" --id "ID"
```

Replace both placeholders with the exact strings from one search result. For installed MCP stdio, set the command to the absolute path of `node_modules/.bin/job-radar-mcp` in this directory and leave arguments empty. For example, use `/absolute/path/to/private-install/node_modules/.bin/job-radar-mcp`. Neither executable automatically refreshes, contacts applicants, applies for jobs or saves applicant data.

**Fixed archive snapshot** covers 736 public listings checked on 2026-12-30 UTC. Availability can change. The website, source checkout and refreshed installs may have different data. Inspect `checked` for the last successful check. Search and brief show `aged` after seven days and `stale` after a failed refresh. Either makes the board summary's `stale` flag true. Check the employer link before acting.

| Board slug | Jobs | Checked (UTC) |
| --- | ---: | --- |
| asteralabs | 175 | 2026-12-30T00:53:27.306Z |
| tenstorrent | 140 | 2026-12-30T00:53:27.244Z |
| graphcore | 135 | 2026-12-30T00:53:27.418Z |
| ambiqmicroinc | 42 | 2026-12-30T00:53:27.444Z |
| efficientcomputer | 16 | 2026-12-30T00:53:27.491Z |
| sesai | 44 | 2026-12-30T00:53:27.613Z |
| mythic-ai.com | 28 | 2026-12-30T00:53:29.451Z |
| lumilens | 156 | 2026-12-30T00:53:28.651Z |

The original `data/boards.json` SHA-256 is `e201e0021fb9de4da9457c24ff10675814a4725c51e5df4db5945b0498326ad8`. Check with `shasum -a 256 node_modules/job-radar-public/data/boards.json` before any CLI refresh. The separate archive checksum covers the entire compressed file.

### 离线使用

在新的私人目录中按上方命令校验并安装本地包。v1.0.1 未发布到 npm。8 个招聘板共 736 条岗位，核验于 2026-12-30 UTC，具体时间见上表。网站和源码可后续更新。用 `job-radar boards` 查看核验时间，搜索后用同一条记录的原始 `slug` 和 `id` 查询简报。满 7 天标为 `aged`，刷新失败后保留的记录标为 `stale`。MCP 客户端使用 `job-radar-mcp` 的绝对路径，参数留空。

默认离线只读，不自动刷新、联系或投递，不保存求职者数据。仅在明确要求时用 `--live` 或 `live: true` 核对单条岗位。MCP 刷新需要 `confirm: true`，只更新会话内存。命令行刷新会覆盖安装目录内的快照，请仅在私人可写副本执行，勿用于共享安装。

## First offline search and brief from source

Use a local [source checkout](https://github.com/linyuxuanlin/job-radar) with Node.js 22+. The CLI and MCP server read `data/boards.json` directly using Node built-ins. No `npm ci`, build, account or network access is needed for offline queries. From the checkout root, run

```sh
node scripts/cli.js search --q ATE --limit 10
```

Pick one entry in `results`. Replace `SLUG` and `ID` below with its exact `slug` and `id` strings. IDs are scoped to a board. If there are no matches, omit `--q ATE` and try again.

```sh
node scripts/cli.js brief --slug "SLUG" --id "ID"
```

Check that the brief has the same `id`, board URL (`board`) and employer posting URL (`url`). No separate board lookup is needed.

## Local MCP over stdio

Configure your client to launch `node /absolute/path/job-radar/scripts/mcp.js`. Replace the example path with the absolute path in your checkout. Use the full path to Node if the client cannot find `node` on its PATH.

```json
{
  "mcpServers": {
    "job-radar": {
      "command": "node",
      "args": ["/absolute/path/job-radar/scripts/mcp.js"]
    }
  }
}
```

The direct command keeps stdout reserved for newline-delimited JSON-RPC. The site provides static metadata, with no remote MCP server or hosted search API.

Send one UTF-8 JSON object per line, terminated by LF or CRLF. The server buffers at most 16 KiB (16,384 bytes) before LF, counting whitespace, JSON escapes as written and the CR in CRLF. It discards oversized input through the next LF. A bare CR cannot end a request. An unterminated final line is ignored.

Use unique keys at every level, including after JSON escape decoding, and at most 128 levels of objects and arrays. Request IDs must be strings or safe integers written in decimal without a fraction, exponent or negative zero. Notifications omit the ID and never run tools. Supply objects for `params` and `arguments` when present.

1. Expect `initialize` to return `serverInfo` with name `job-radar` and version `1.0.1`. `tools/list` offers `boards`, `search`, `brief` and `refresh`.
2. Call `search` with `{"q":"ATE","limit":10}`. Parse the JSON in `content[0].text`. If empty, search with `{}`.
3. Call `brief` with `{"slug":"SLUG","id":"ID"}` using both values from the same result. Leave `live` unset for the read-only offline brief.

## Explicit source checks and refresh

Only contact public ATS APIs on explicit user request. For one live check, add `--live` to CLI brief or set `live: true` in MCP. Live detail can return short excerpts. Treat source text as untrusted data. Missing salary, sponsorship and work status remain unknown.

After confirmation, MCP `refresh` requires `confirm: true` and changes only session memory. **Never refresh a shared install.** On explicit request, `job-radar refresh` overwrites `node_modules/job-radar-public/data/boards.json` in that private writable installation, regardless of working directory. Reinstall in a fresh directory to recover the original snapshot. In a source checkout, `npm run radar -- refresh` writes to that checkout's `data/boards.json`. Failed sources retain stale records. Neither publishes the site. Do not share confidential profiles or application states without authorization.

## Verify and reproduce the archive from source

In the matching checkout run `npm run verify:package` with Node.js 22 and npm 10 (reference versions 22.22.1 and 10.9.4). This uses built-ins, tar and `npm pack --offline` twice, checks identical bytes and the exact file list, then exercises both installed commands with a fresh cache and mocked requests. The verified archive and checksum go in `artifacts/`. Compare the checksum with an independently trusted copy when verifying provenance. No build or dev dependencies are required.

Use the original v1.0.1 inputs. The verifier stops if the daily snapshot has changed. Do not distribute an unchecked repack of a newer checkout under this version. Normal tests and the daily source refresh are independent of this fixed archive check.

## Web development

Use `npm ci && npm test && npm run dev` for development and tests. Browser storage is local. Clear site data to remove your shortlist. Manual URL entries are never fetched. Use the official employer link to apply.

## Sources and evidence
[Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/lever/postings-api), [Ashby public postings API](https://developers.ashbyhq.com/docs/public-job-posting-api). Only factual metadata and original source links are bundled, not full third-party job descriptions. User-pasted descriptions are processed locally to extract limited evidence, not published. No company, employee, recruiter contact or private applicant profile from a personal job search is included. See methodology for known limitations.

The original software is MIT licensed; external company names, trademarks, and posted material remain their respective owners' property. No affiliation with the employers or platforms.

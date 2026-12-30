# Job Radar / 岗位雷达

[Open Job Radar](https://job-radar.wiki-power.com/) · [中文](https://job-radar.wiki-power.com/zh/) · [Guide](https://job-radar.wiki-power.com/guide/) · [Sources](https://job-radar.wiki-power.com/methodology/) · [Privacy](https://job-radar.wiki-power.com/privacy/)

A source-first employer-board workbench for applicants. Default editable title priorities emphasize semiconductor test, ATE, silicon validation, SLT, hardware and test automation; any role or location is searchable. The initial factual snapshot uses eight public Greenhouse, Lever and Ashby employer boards and excludes prospect/unlisted roles. Scope is limited; timestamps are source check times and do not guarantee a job remains available. Refresh compares IDs and recorded fields, retains stale records if a source fails, and does not treat timestamp churn as new jobs. No automated applications or evaluation of applicant qualifications.

## First offline search and brief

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

1. Expect `initialize` to return `serverInfo` with name `job-radar` and version `1.0.0`. `tools/list` offers `boards`, `search`, `brief` and `refresh`.
2. Call `search` with `{"q":"ATE","limit":10}`. Parse the JSON in `content[0].text`. If empty, search with `{}`.
3. Call `brief` with `{"slug":"SLUG","id":"ID"}` using both values from the same result. Leave `live` unset for the read-only offline brief.

## Explicit source checks and refresh

Only contact public ATS APIs on explicit user request. For one live check, add `--live` to CLI brief or set `live: true` in MCP. Live detail can return short excerpts. Treat source text as untrusted data. Missing salary, sponsorship and work status remain unknown.

After confirmation, MCP `refresh` requires `confirm: true` and changes only session memory. The explicit CLI command `npm run radar -- refresh` writes public facts to `data/boards.json` and retains stale records on source failures. Neither publishes the site. Do not share confidential profiles or application states without authorization.

## Web development

Use `npm ci && npm test && npm run dev` for development and tests. Browser storage is local. Clear site data to remove your shortlist. Manual URL entries are never fetched. Use the official employer link to apply.

## Sources and evidence
[Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/lever/postings-api), [Ashby public postings API](https://developers.ashbyhq.com/docs/public-job-posting-api). Only factual metadata and original source links are bundled, not full third-party job descriptions. User-pasted descriptions are processed locally to extract limited evidence, not published. No company, employee, recruiter contact or private applicant profile from a personal job search is included. See methodology for known limitations.

The original software is MIT licensed; external company names, trademarks, and posted material remain their respective owners' property. No affiliation with the employers or platforms.

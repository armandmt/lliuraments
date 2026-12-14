# Deliveries MCP server

A small local MCP server (stdio transport) that lets an agent query, add and
remove student deliveries in `data/lliuraments.json` without editing the file
by hand.

The server resolves the data file relative to `server.js` using `import.meta.url`,
so it does not depend on the current working directory. It reads and writes the
existing structure (`practices`, `students`, `deliveries` and `idCounters`)
without changing it, and saves the file as JSON indented with two spaces.

## Requirements and installation

- Node.js with ES modules support.
- Dependencies: `@modelcontextprotocol/sdk` and `zod`.

```sh
npm --prefix .agents/mcp/deliveries install
```

## Running

The server is registered in the project's `opencode.json` as a local MCP server:

```json
{
  "mcp": {
    "deliveries": {
      "type": "local",
      "command": ["node", ".agents/mcp/deliveries/server.js"]
    }
  }
}
```

It communicates over stdio and writes no logs to stdout.

## Tools

### `list_pending`

Lists, for each student (or only for students in the given group), the practices
the student has not delivered yet.

- `group` (optional string): exact group name to filter by, for example `2H`.

The result is a JSON array with entries shaped like:

```json
{
  "studentId": 1,
  "name": "Aitana Ferrer",
  "group": "2H",
  "pending": [
    {
      "practiceId": 3,
      "title": "Fitxers i streams",
      "dueDate": "2027-12-18"
    }
  ]
}
```

Students with no pending practices are included with an empty `pending` array.

### `add_delivery`

Adds a delivery to `deliveries` and saves the data file.

- `studentId` (integer, required): id of an existing student.
- `practiceId` (integer, required): id of an existing practice.
- `date` (string, required): a real calendar date in `YYYY-MM-DD` format.

It returns an error without saving anything when:

- the student does not exist;
- the practice does not exist;
- the date is not a real date in `YYYY-MM-DD` format;
- the student has already delivered that practice.

### `remove_delivery`

Removes the matching delivery from `deliveries` and saves the data file.

- `studentId` (integer, required): student id.
- `practiceId` (integer, required): practice id.

It returns an error without saving anything when the student or practice does
not exist or when that delivery does not exist.

All errors returned by the tools are marked as tool errors and include a message
explaining what failed.

## Tests

The tests use `node:test` and `node:assert` with in-memory sample data. They do
not read or modify `data/lliuraments.json`.

```sh
npm --prefix .agents/mcp/deliveries test
```

The pure logic is exported as functions that receive the data object as a
parameter: `listPending(data, group)`, `validateDate(date)`,
`validateNewDelivery(data, delivery)`, `addDelivery(data, delivery)` and
`removeDelivery(data, delivery)`.
